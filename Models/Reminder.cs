namespace Daftar.Models;

/// <summary>یادآور مالی: پرداختی که باید در یک تاریخ انجام شود (قسط، اجاره، قبض…). مبلغ به ریال.</summary>
public class Reminder
{
    public int Id { get; set; }
    /// <summary>تاریخ شمسی سررسید به شکل 1405/09/20.</summary>
    public string Date { get; set; } = "";
    /// <summary>"pay" = بدهکارم (پرداختنی)، "receive" = بستانکارم (دریافتنی).</summary>
    public string Kind { get; set; } = "pay";
    public long Amount { get; set; }
    public string Description { get; set; } = "";
    /// <summary>زمان زدن «پرداخت کردم» یا «دریافت کردم» (UTC). null یعنی هنوز انجام نشده.</summary>
    public DateTime? PaidAt { get; set; }
    public DateTime CreatedAt { get; set; }
}
