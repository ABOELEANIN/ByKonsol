"""Limits and output of the spreadsheet converter (api/xls2csv.py). Run: python -m unittest discover tests/python"""
import gzip, io, sys, unittest, zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[2] / 'api'))
import xls2csv as x
from openpyxl import Workbook


def xlsx(rows):
    wb = Workbook()
    for r in rows:
        wb.active.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def text(sheet):
    return gzip.decompress(sheet.finish()).decode('utf-8')


class Converter(unittest.TestCase):
    def test_keeps_rows_and_inner_blank_rows_but_not_trailing_ones(self):
        _, sheet, _ = x.read_xlsx(xlsx([['PO', 'قطعة'], [None, None], [1.0, 2.5], ['', None]]))
        self.assertEqual((sheet.rows, sheet.cols), (3, 2))
        self.assertEqual(text(sheet), 'PO,قطعة\r\n\r\n1,2.5\r\n')

    def test_gunzip_limit(self):
        self.assertEqual(x.gunzip(gzip.compress(b'a' * 50), 50), b'a' * 50)
        with self.assertRaises(x.TooBig):
            x.gunzip(gzip.compress(b'a' * 51), 50)
        with self.assertRaises(EOFError):
            x.gunzip(gzip.compress(b'a' * 5000)[:-9])

    def test_xlsx_that_unpacks_to_too_much(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
            with z.open('xl/worksheets/sheet1.xml', 'w', force_zip64=True) as f:
                for _ in range(x.MAX_XLSX_PARTS // 1_000_000 + 1):
                    f.write(b' ' * 1_000_000)
        with self.assertRaises(x.TooBig):
            x.read_xlsx(buf.getvalue())

    def test_row_and_column_limits(self):
        sheet = x.Sheet()
        sheet.add(['a'] + [''] * x.MAX_COLS)  # formatted empty cells to the right
        self.assertEqual(sheet.cols, 1)
        with self.assertRaises(x.TooBig):
            sheet.add(['a'] * (x.MAX_COLS + 1))
        for _ in range(x.MAX_ROWS):
            sheet.add([''])  # formatted empty rows below
        self.assertEqual(sheet.rows, 1)
        with self.assertRaises(x.TooBig):
            sheet.add(['a'])


if __name__ == '__main__':
    unittest.main()
