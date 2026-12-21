"""Converts an uploaded spreadsheet (old .xls, or a large .xlsx) to CSV for the order importer.

The browser uploads the file gzipped to the private 'order-imports' bucket under <company id>/, then calls this
function with the signed-in person's access token. Storage rules only let that company's Logistics Manager
(or a platform admin) read or write there, and this function acts with the person's own token.
The CSV is written back gzipped next to the source, and the source is deleted.
"""
import csv, datetime, gzip, io, json, os, re, urllib.error, urllib.request, zipfile, zlib
from http.server import BaseHTTPRequestHandler

URL = (os.environ.get('NEXT_PUBLIC_SUPABASE_URL') or '').rstrip('/')
ANON = os.environ.get('NEXT_PUBLIC_SUPABASE_ANON_KEY') or ''
BUCKET = 'order-imports'
PATH_RE = re.compile(r'^[0-9a-f-]{36}/[0-9A-Za-z_-]{8,80}\.(xls|xlsx|xlsm)\.gz$')

MAX_REQUEST = 10_000  # bytes of the JSON request ({"path": ...})
MAX_GZ = 20 * 1024 * 1024  # the size limit of the storage bucket
MAX_FILE = 100 * 1024 * 1024  # the spreadsheet after gunzip
MAX_XLSX_PARTS = 500 * 1024 * 1024  # an .xlsx is itself a zip: all its parts unpacked
MAX_ROWS = 200_000
MAX_COLS = 500

TOO_LARGE = 'This file is too large to convert. Split it into smaller files and try again.'
TOO_MANY = 'This spreadsheet has too many rows or columns. Delete the empty ones or split the file, then try again.'


class TooBig(Exception):
    """The upload is over a limit; the message is shown to the person."""


def gunzip(data, limit=MAX_FILE):
    """gzip.decompress with a limit on the unpacked size (a few KB can unpack to gigabytes)."""
    d = zlib.decompressobj(wbits=31)
    out = d.decompress(data, limit + 1)
    if len(out) > limit:
        raise TooBig(TOO_LARGE)
    if not d.eof:
        raise EOFError('The gzip file is cut off')
    return out


def storage(method, path, token, body=None, ctype=None):
    url = f'{URL}/storage/v1/object/{BUCKET}' + (f'/{path}' if path else '')
    headers = {'apikey': ANON, 'Authorization': f'Bearer {token}'}
    if ctype:
        headers['Content-Type'] = ctype
    if method == 'POST':
        headers['x-upsert'] = 'true'
    req = urllib.request.Request(url, data=body, method=method, headers=headers)
    with urllib.request.urlopen(req, timeout=50) as r:
        out = r.read(MAX_GZ + 1)
    if len(out) > MAX_GZ:
        raise TooBig(TOO_LARGE)
    return out


def cell_text(v):
    if v is None:
        return ''
    if isinstance(v, float):
        return str(int(v)) if v.is_integer() else repr(v)
    if isinstance(v, (datetime.datetime, datetime.date)):
        return v.strftime('%Y-%m-%d')
    return str(v).strip()


class Sheet:
    """Writes rows straight to gzipped CSV, so a large sheet is never held as a list of cells."""

    def __init__(self):
        self.rows = self.cols = self.blank = 0
        self._buf = io.BytesIO()
        self._text = io.TextIOWrapper(gzip.GzipFile(fileobj=self._buf, mode='wb', compresslevel=6), 'utf-8', newline='')
        self._csv = csv.writer(self._text)

    def add(self, row):
        # Excel often keeps formatted but empty cells and rows to the right and below: they are not counted.
        if len(row) > MAX_COLS:
            row = list(row)
            while row and not row[-1]:
                row.pop()
        if not any(row):
            self.blank += 1
            return
        if self.rows + self.blank >= MAX_ROWS or len(row) > MAX_COLS:
            raise TooBig(TOO_MANY)
        for _ in range(self.blank):
            self._csv.writerow([])
        self._csv.writerow(row)
        self.rows += self.blank + 1
        self.cols = max(self.cols, len(row))
        self.blank = 0

    def finish(self):
        self._text.close()
        return self._buf.getvalue()


def read_xls(data):
    import xlrd
    wb = xlrd.open_workbook(file_contents=data, on_demand=True)
    best = None
    for name in wb.sheet_names():
        sh = wb.sheet_by_name(name)
        if best is None or sh.nrows * sh.ncols > best[1]:
            best = (name, sh.nrows * sh.ncols)
        wb.unload_sheet(name)
    sh = wb.sheet_by_name(best[0])
    out = Sheet()
    for r in range(sh.nrows):
        row = []
        for c in range(sh.ncols):
            cell = sh.cell(r, c)
            if cell.ctype == xlrd.XL_CELL_DATE:
                try:
                    row.append(xlrd.xldate_as_datetime(cell.value, wb.datemode).strftime('%Y-%m-%d'))
                    continue
                except Exception:
                    pass
            row.append(cell_text(cell.value))
        out.add(row)
    return best[0], out, sh.nrows >= 65536


def read_xlsx(data):
    from openpyxl import load_workbook
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        # zipfile never unpacks a part beyond the size declared here.
        if sum(i.file_size for i in z.infolist()) > MAX_XLSX_PARTS:
            raise TooBig(TOO_LARGE)
    wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    best = max(wb.worksheets, key=lambda ws: (ws.max_row or 0) * (ws.max_column or 0))
    out = Sheet()
    for row in best.iter_rows(values_only=True):
        out.add([cell_text(v) for v in row])
    return best.title, out, False


class handler(BaseHTTPRequestHandler):
    def reply(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        try:
            auth = self.headers.get('Authorization', '')
            if not auth.startswith('Bearer ') or not URL or not ANON:
                return self.reply(401, {'error': 'Sign in first'})
            token = auth[7:]
            length = int(self.headers.get('Content-Length') or 0)
            if not 0 <= length <= MAX_REQUEST:
                return self.reply(413, {'error': 'Unexpected request size'})
            req = json.loads(self.rfile.read(length) or b'{}')
            path = str(req.get('path') or '')
            if not PATH_RE.match(path):
                return self.reply(400, {'error': 'Unexpected file name'})
            try:
                raw = gunzip(storage('GET', path, token))
            except urllib.error.HTTPError as e:
                return self.reply(403 if e.code in (400, 401, 403, 404) else 502, {'error': 'The uploaded file could not be opened. Only the Logistics Manager can convert files.'})
            try:
                if path.endswith('.xls.gz'):
                    if raw[:1] == b'<' or raw[:5].lower() == b'<?xml':
                        return self.reply(422, {'error': 'This .xls is really a web page. Open it in Excel and save it as .xlsx or CSV.'})
                    title, sheet, at_limit = read_xls(raw)
                else:
                    title, sheet, at_limit = read_xlsx(raw)
            except TooBig:
                raise
            except Exception as e:
                return self.reply(422, {'error': f'The spreadsheet could not be read ({type(e).__name__}). Save it as .xlsx or CSV and try again.'})
            out_path = re.sub(r'\.(xls|xlsx|xlsm)\.gz$', '.csv.gz', path)
            storage('POST', out_path, token, sheet.finish(), 'application/gzip')
            try:
                storage('DELETE', None, token, json.dumps({'prefixes': [path]}).encode(), 'application/json')
            except Exception:
                pass
            return self.reply(200, {'csv_path': out_path, 'sheet': title, 'rows': sheet.rows, 'cols': sheet.cols, 'at_row_limit': at_limit})
        except TooBig as e:
            return self.reply(413, {'error': str(e)})
        except Exception as e:
            return self.reply(500, {'error': f'Conversion failed ({type(e).__name__})'})
