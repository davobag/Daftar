using System.Globalization;
using Daftar.Data;
using Daftar.Export;
using Microsoft.EntityFrameworkCore;

namespace Daftar.Endpoints;

/// <summary>خروجی اکسل از همه‌ی حساب‌ها، زیرحساب‌ها، تفصیلی‌ها و سندها. فقط می‌خواند و چیزی را تغییر نمی‌دهد.</summary>
public static class ExportEndpoints
{
    public static void MapExportEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/export/xlsx", async (AppDbContext db) =>
        {
            var accounts = await db.Accounts.AsNoTracking().OrderBy(a => a.Code).ToListAsync();
            var details = await db.Details.AsNoTracking().OrderBy(d => d.Code).ToListAsync();
            var entries = await db.JournalEntries.AsNoTracking()
                .OrderBy(e => e.Date).ThenBy(e => e.CreatedAt).ThenBy(e => e.Id).ToListAsync();

            var acc = accounts.ToDictionary(a => a.Id);
            var det = details.ToDictionary(d => d.Id);
            var pc = new PersianCalendar();
            string Fa(DateTime utc)
            {
                // زمان‌ها به وقت تهران (UTC+3:30) نوشته می‌شوند
                var t = utc.AddMinutes(210);
                return $"{pc.GetYear(t):0000}/{pc.GetMonth(t):00}/{pc.GetDayOfMonth(t):00} {t:HH:mm}";
            }
            // حساب اصلیِ یک زیرحساب (یا خود حساب اگر اصلی است)
            Models.Account Main(Models.Account a) => a.ParentId is int p && acc.TryGetValue(p, out var m) ? m : a;

            var x = new XlsxWriter();

            // ترتیب حساب‌ها: هر حساب اصلی و بلافاصله زیرحساب‌هایش
            var ordered = accounts.Where(a => a.ParentId is null || !acc.ContainsKey(a.ParentId.Value))
                .SelectMany(m => new[] { m }.Concat(accounts.Where(c => c.ParentId == m.Id)));
            x.AddSheet("حساب‌ها",
                ["کد", "نام حساب", "نوع", "کد حساب اصلی", "نام حساب اصلی", "تعداد سند", "تاریخ ایجاد"],
                [10, 30, 10, 14, 30, 11, 18],
                ordered.Select(a => new object?[]
                {
                    a.Code, a.Name, a.ParentId is null ? "اصلی" : "زیرحساب",
                    a.ParentId is null ? null : Main(a).Code, a.ParentId is null ? null : Main(a).Name,
                    entries.Count(e => e.AccountId == a.Id || e.CounterAccountId == a.Id), Fa(a.CreatedAt),
                }));

            x.AddSheet("سندها",
                ["ردیف", "شناسه", "تاریخ", "کد حساب", "نام حساب", "حساب اصلی", "تفصیلی",
                 "بدهکار (ریال)", "بستانکار (ریال)", "کد حساب متقابل", "نام حساب متقابل", "تفصیلی متقابل",
                 "روش پرداخت", "شرح", "زمان ثبت"],
                [7, 9, 12, 10, 26, 22, 16, 16, 16, 14, 26, 16, 18, 45, 18],
                entries.Select((e, i) =>
                {
                    var a = acc[e.AccountId];
                    var c = e.CounterAccountId is int ci ? acc.GetValueOrDefault(ci) : null;
                    return new object?[]
                    {
                        i + 1, (int)e.Id, e.Date, a.Code, a.Name, a.ParentId is null ? null : Main(a).Name,
                        e.DetailId is int d ? det.GetValueOrDefault(d)?.Name : null,
                        e.Debit, e.Credit, c?.Code, c?.Name,
                        e.CounterDetailId is int cd ? det.GetValueOrDefault(cd)?.Name : null,
                        e.PaymentMethod, e.Description, Fa(e.CreatedAt),
                    };
                }));

            x.AddSheet("تفصیلی‌ها", ["کد", "نام", "تاریخ ایجاد"], [10, 30, 18],
                details.Select(d => new object?[] { d.Code, d.Name, Fa(d.CreatedAt) }));

            // مانده‌ی هر حساب: سند روی خود حساب + اثر برعکس روی حساب متقابل
            x.AddSheet("مانده حساب‌ها",
                ["کد", "نام حساب", "حساب اصلی", "جمع بدهکار (ریال)", "جمع بستانکار (ریال)", "مانده (ریال)"],
                [10, 30, 26, 18, 18, 18],
                ordered.Select(a =>
                {
                    long dr = entries.Where(e => e.AccountId == a.Id).Sum(e => e.Debit)
                              + entries.Where(e => e.CounterAccountId == a.Id).Sum(e => e.Credit);
                    long cr = entries.Where(e => e.AccountId == a.Id).Sum(e => e.Credit)
                              + entries.Where(e => e.CounterAccountId == a.Id).Sum(e => e.Debit);
                    return new object?[] { a.Code, a.Name, a.ParentId is null ? null : Main(a).Name, dr, cr, dr - cr };
                }));

            var now = DateTime.UtcNow.AddMinutes(210);
            var name = $"daftar-{pc.GetYear(now):0000}-{pc.GetMonth(now):00}-{pc.GetDayOfMonth(now):00}.xlsx";
            return Results.File(x.ToBytes(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", name);
        }).RequireAuthorization();
    }
}
