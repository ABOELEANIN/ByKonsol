"""Converts an uploaded spreadsheet (old .xls, or a large .xlsx) to CSV for the order importer.

The browser uploads the file gzipped to the private 'order-imports' bucket under <company id>/, then calls this
function with the signed-in person's access token. Storage rules only let that company's Logistics Manager
(or a platform admin) read or write there, and this function acts with the person's own token.
The CSV is written back gzipped next to the source, and the source is deleted.
"""
import csv, datetime, gzip, io, json, os, re, urllib.error, urllib.request
from http.server import BaseHTTPRequestHandler

URL = (os.environ.get('NEXT_PUBLIC_SUPABASE_URL') or '').rstrip('/')
ANON = os.environ.get('NEXT_PUBLIC_SUPABASE_ANON_KEY') or ''
BUCKET = 'order-imports'
PATH_RE = re.compile(r'^[0-9a-f-]{36}/[0-9A-Za-z_-]{8,80}\.(xls|xlsx|xlsm)\.gz$')


def storage(method, path, token, body=None, ctype=None):
    url = f'{URL}/storage/v1/object/{BUCKET}' + (f'/{path}' if path else '')
    headers = {'apikey': ANON, 'Authorization': f'Bearer {token}'}
    if ctype:
        headers['Content-Type'] = ctype
    if method == 'POST':
        headers['x-upsert'] = 'true'
    req = urllib.request.Request(url, data=body, method=method, headers=headers)
    with urllib.request.urlopen(req, timeout=50) as r:
        return r.read()


def cell_text(v):
    if v is None:
        return ''
    if isinstance(v, float):
        return str(int(v)) if v.is_integer() else repr(v)
    if isinstance(v, (datetime.datetime, datetime.date)):
        return v.strftime('%Y-%m-%d')
    return str(v).strip()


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
    rows = []
    for r in range(sh.nrows):
        out = []
        for c in range(sh.ncols):
            cell = sh.cell(r, c)
            if cell.ctype == xlrd.XL_CELL_DATE:
                try:
                    out.append(xlrd.xldate_as_datetime(cell.value, wb.datemode).strftime('%Y-%m-%d'))
                    continue
                except Exception:
                    pass
            out.append(cell_text(cell.value))
        rows.append(out)
    return best[0], rows, sh.nrows >= 65536


def read_xlsx(data):
    from openpyxl import load_workbook
    wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    best = max(wb.worksheets, key=lambda ws: (ws.max_row or 0) * (ws.max_column or 0))
    rows = [[cell_text(v) for v in row] for row in best.iter_rows(values_only=True)]
    while rows and not any(rows[-1]):
        rows.pop()
    return best.title, rows, False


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
            req = json.loads(self.rfile.read(length) or b'{}')
            path = str(req.get('path') or '')
            if not PATH_RE.match(path):
                return self.reply(400, {'error': 'Unexpected file name'})
            try:
                raw = gzip.decompress(storage('GET', path, token))
            except urllib.error.HTTPError as e:
                return self.reply(403 if e.code in (400, 401, 403, 404) else 502, {'error': 'The uploaded file could not be opened. Only the Logistics Manager can convert files.'})
            try:
                if path.endswith('.xls.gz'):
                    if raw[:1] == b'<' or raw[:5].lower() == b'<?xml':
                        return self.reply(422, {'error': 'This .xls is really a web page. Open it in Excel and save it as .xlsx or CSV.'})
                    sheet, rows, at_limit = read_xls(raw)
                else:
                    sheet, rows, at_limit = read_xlsx(raw)
            except Exception as e:
                return self.reply(422, {'error': f'The spreadsheet could not be read ({type(e).__name__}). Save it as .xlsx or CSV and try again.'})
            buf = io.StringIO()
            csv.writer(buf).writerows(rows)
            out_path = re.sub(r'\.(xls|xlsx|xlsm)\.gz$', '.csv.gz', path)
            storage('POST', out_path, token, gzip.compress(buf.getvalue().encode('utf-8'), 6), 'application/gzip')
            try:
                storage('DELETE', None, token, json.dumps({'prefixes': [path]}).encode(), 'application/json')
            except Exception:
                pass
            return self.reply(200, {'csv_path': out_path, 'sheet': sheet, 'rows': len(rows), 'cols': max((len(r) for r in rows), default=0), 'at_row_limit': at_limit})
        except Exception as e:
            return self.reply(500, {'error': f'Conversion failed ({type(e).__name__})'})
