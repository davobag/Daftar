using System.Text.RegularExpressions;
using Daftar.Data;
using Daftar.Models;
using Microsoft.EntityFrameworkCore;

namespace Daftar.Endpoints;

public record ReminderInput(string? Date, long Amount, string? Description, string? Kind = "pay");

public static class ReminderEndpoints
{
    private static readonly Regex DateRx = new(@"^(\d{4})/(\d{2})/(\d{2})$", RegexOptions.Compiled);

    public static void MapReminderEndpoints(this IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/reminders").RequireAuthorization();

        g.MapGet("/", async (AppDbContext db) =>
            await db.Reminders.AsNoTracking().OrderBy(r => r.Date).ThenBy(r => r.Id)
                .Select(r => new { r.Id, r.Date, r.Kind, r.Amount, r.Description, r.PaidAt, r.CreatedAt }).ToListAsync());

        // تعداد یادآورهای پرداخت‌نشده (برای انتقال خودکار به صفحه‌ی یادآور و نشان روی منو)
        g.MapGet("/pending", async (AppDbContext db) => new { count = await db.Reminders.CountAsync(r => r.PaidAt == null) });

        g.MapPost("/", async (ReminderInput input, AppDbContext db) =>
        {
            var errors = Validate(input);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            var r = new Reminder { CreatedAt = DateTime.UtcNow };
            Apply(input, r);
            db.Reminders.Add(r);
            await db.SaveChangesAsync();
            return Results.Created($"/api/reminders/{r.Id}", r);
        });

        g.MapPut("/{id:int}", async (int id, ReminderInput input, AppDbContext db) =>
        {
            var r = await db.Reminders.FindAsync(id);
            if (r is null) return Results.NotFound();
            var errors = Validate(input);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            Apply(input, r);
            await db.SaveChangesAsync();
            return Results.Ok(r);
        });

        g.MapPost("/{id:int}/paid", async (int id, bool? undo, AppDbContext db) =>
        {
            var r = await db.Reminders.FindAsync(id);
            if (r is null) return Results.NotFound();
            r.PaidAt = undo == true ? null : DateTime.UtcNow;
            await db.SaveChangesAsync();
            return Results.Ok(r);
        });

        g.MapDelete("/{id:int}", async (int id, AppDbContext db) =>
        {
            var n = await db.Reminders.Where(r => r.Id == id).ExecuteDeleteAsync();
            return n == 0 ? Results.NotFound() : Results.NoContent();
        });
    }

    private static Dictionary<string, string[]> Validate(ReminderInput i)
    {
        var e = new Dictionary<string, string[]>();
        var m = DateRx.Match(i.Date ?? "");
        if (!m.Success) e["date"] = ["تاریخ باید به شکل 1405/09/20 باشد."];
        else
        {
            int mo = int.Parse(m.Groups[2].Value), d = int.Parse(m.Groups[3].Value);
            if (mo < 1 || mo > 12 || d < 1 || d > (mo <= 6 ? 31 : 30)) e["date"] = ["تاریخ معتبر نیست."];
        }
        if (i.Amount <= 0) e["amount"] = ["مبلغ را وارد کنید."];
        if (i.Kind is not ("pay" or "receive")) e["kind"] = ["نوع یادآور باید بدهکار یا بستانکار باشد."];
        if (string.IsNullOrWhiteSpace(i.Description)) e["description"] = ["شرح را بنویسید."];
        else if (i.Description.Length > 500) e["description"] = ["شرح خیلی بلند است."];
        return e;
    }

    private static void Apply(ReminderInput i, Reminder r)
    {
        r.Date = i.Date!;
        r.Amount = i.Amount;
        r.Kind = i.Kind!;
        r.Description = AccountInput.NormalizeName(i.Description!);
    }
}
