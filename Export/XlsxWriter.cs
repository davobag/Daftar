using System.Globalization;
using System.IO.Compression;
using System.Security;
using System.Text;

namespace Daftar.Export;

/// <summary>سازنده‌ی ساده‌ی فایل اکسل (.xlsx) بدون کتابخانه‌ی جانبی.
/// هر برگه راست‌به‌چپ است، سطر اول عنوان ستون‌ها (پررنگ و ثابت) و اعداد با جداکننده‌ی هزارگان.</summary>
public sealed class XlsxWriter
{
    private sealed record Sheet(string Name, string[] Headers, double[] Widths, List<object?[]> Rows);
    private readonly List<Sheet> _sheets = [];

    public void AddSheet(string name, string[] headers, double[] widths, IEnumerable<object?[]> rows) =>
        _sheets.Add(new Sheet(name, headers, widths, rows.ToList()));

    public byte[] ToBytes()
    {
        using var ms = new MemoryStream();
        using (var zip = new ZipArchive(ms, ZipArchiveMode.Create, true))
        {
            Put(zip, "[Content_Types].xml", ContentTypes());
            Put(zip, "_rels/.rels",
                """<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>""");
            Put(zip, "xl/workbook.xml", Workbook());
            Put(zip, "xl/_rels/workbook.xml.rels", WorkbookRels());
            Put(zip, "xl/styles.xml", Styles);
            for (int i = 0; i < _sheets.Count; i++)
                Put(zip, $"xl/worksheets/sheet{i + 1}.xml", SheetXml(_sheets[i]));
        }
        return ms.ToArray();
    }

    private static void Put(ZipArchive zip, string path, string content)
    {
        using var s = zip.CreateEntry(path, CompressionLevel.Optimal).Open();
        s.Write(new UTF8Encoding(false).GetBytes(content));
    }

    private static string X(string s)
    {
        // حذف کاراکترهای کنترلی که در XML مجاز نیستند
        var sb = new StringBuilder(s.Length);
        foreach (var c in s)
            if (c == '\t' || c == '\n' || c == '\r' || c >= 0x20) sb.Append(c);
        return SecurityElement.Escape(sb.ToString())!;
    }

    private string ContentTypes()
    {
        var sb = new StringBuilder("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>""");
        for (int i = 1; i <= _sheets.Count; i++)
            sb.Append($"""<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>""");
        return sb.Append("</Types>").ToString();
    }

    private string Workbook()
    {
        var sb = new StringBuilder("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>""");
        for (int i = 0; i < _sheets.Count; i++)
            sb.Append($"""<sheet name="{X(_sheets[i].Name)}" sheetId="{i + 1}" r:id="rId{i + 1}"/>""");
        sb.Append("</sheets>");
        // نام تعریف‌شده برای فیلتر هر برگه (اکسل بدون آن هم فیلتر را نشان می‌دهد، ولی این‌طور استانداردتر است)
        if (_sheets.Count > 0)
        {
            sb.Append("<definedNames>");
            for (int i = 0; i < _sheets.Count; i++)
            {
                var sh = _sheets[i];
                if (sh.Headers.Length == 0) continue;
                var name = X(sh.Name.Replace("'", "''"));
                sb.Append($"""<definedName name="_xlnm._FilterDatabase" localSheetId="{i}" hidden="1">'{name}'!$A$1:${Col(sh.Headers.Length - 1)}${sh.Rows.Count + 1}</definedName>""");
            }
            sb.Append("</definedNames>");
        }
        return sb.Append("</workbook>").ToString();
    }

    private string WorkbookRels()
    {
        var sb = new StringBuilder("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">""");
        for (int i = 0; i < _sheets.Count; i++)
            sb.Append($"""<Relationship Id="rId{i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i + 1}.xml"/>""");
        sb.Append($"""<Relationship Id="rId{_sheets.Count + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>""");
        return sb.Append("</Relationships>").ToString();
    }

    // سبک‌ها: 0 عادی، 1 عنوان پررنگ با زمینه‌ی خاکستری، 2 عدد با جداکننده‌ی هزارگان
    private const string Styles = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE7E6E6"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>""";

    private static string Col(int i)
    {
        var s = "";
        for (i++; i > 0; i = (i - 1) / 26) s = (char)('A' + (i - 1) % 26) + s;
        return s;
    }

    private static string SheetXml(Sheet sh)
    {
        var sb = new StringBuilder("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">""");
        sb.Append("""<sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>""");
        if (sh.Widths.Length > 0)
        {
            sb.Append("<cols>");
            for (int i = 0; i < sh.Widths.Length; i++)
                sb.Append($"""<col min="{i + 1}" max="{i + 1}" width="{sh.Widths[i].ToString(CultureInfo.InvariantCulture)}" customWidth="1"/>""");
            sb.Append("</cols>");
        }
        sb.Append("<sheetData>");
        AppendRow(sb, 1, sh.Headers.Cast<object?>().ToArray(), header: true);
        for (int r = 0; r < sh.Rows.Count; r++) AppendRow(sb, r + 2, sh.Rows[r], header: false);
        sb.Append("</sheetData>");
        if (sh.Headers.Length > 0)
            sb.Append($"""<autoFilter ref="A1:{Col(sh.Headers.Length - 1)}{sh.Rows.Count + 1}"/>""");
        return sb.Append("</worksheet>").ToString();
    }

    private static void AppendRow(StringBuilder sb, int rowNum, object?[] cells, bool header)
    {
        sb.Append($"<row r=\"{rowNum}\">");
        for (int c = 0; c < cells.Length; c++)
        {
            var v = cells[c];
            if (v is null) continue;
            var cellRef = Col(c) + rowNum;
            if (v is long or int or short or decimal or double)
            {
                var num = Convert.ToString(v, CultureInfo.InvariantCulture);
                // long = مبلغ (با جداکننده‌ی هزارگان)؛ int = کد یا شناسه (بدون جداکننده)
                var style = header ? " s=\"1\"" : v is int or short ? "" : " s=\"2\"";
                sb.Append($"<c r=\"{cellRef}\"{style}><v>{num}</v></c>");
            }
            else
            {
                var text = v.ToString() ?? "";
                if (text.Length == 0) continue;
                sb.Append($"<c r=\"{cellRef}\" t=\"inlineStr\"{(header ? " s=\"1\"" : "")}><is><t xml:space=\"preserve\">{X(text)}</t></is></c>");
            }
        }
        sb.Append("</row>");
    }
}
