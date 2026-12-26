# Using ORBIS at Flowgrid

## Sign in and check your workspace

Open the address Flowgrid provided. Choose **Enter Workspace**, then **Sign in**. Use your work email and the password shared privately with you. Check the workspace name at the top before uploading anything.

Choose **Account** or **Import CSV** to reach the account controls. If you belong to more than one workspace, select the destination, choose **Switch and sign in** and authenticate again. Use **Sign out** when you finish. If your session expires, sign in again and verify the workspace and latest activity before repeating any action.

## Prepare your directory

Open **Settings**. Search **Vendors** by name or code. Under **Bank accounts**, confirm the label, code and last four digits. Only administrators can add or edit entries. If the entry is missing, ask your workspace administrator to add it. The importer never creates a vendor for you.

Use a short unique code. For a bank, enter a display name and only the requested last four digits. Never use a full account number as the name or code. Check the code and suffix carefully before saving. They cannot be edited later. To retire an entry, edit it, clear **Active** and confirm. Historical records stay available.

![Vendor search](performance/final/directory.png)

[Bank account on mobile](performance/final/account-mobile.png)

## Prepare and import files

1. Choose **Import CSV**. Select **Invoices** or **Bank statement** and download the matching template.
2. Keep the header. Enter one record per row, use YYYY-MM-DD dates and enter INR amounts with up to two decimal places. Omit currency signs and thousands separators. Save as UTF-8 CSV. The limit is 10 MiB and 10,000 rows per file.
3. For invoices, enter invoice number, exact vendor code, issue date, due date, amount and currency. Due date must be on or after issue date.
4. For statements, enter a unique bank reference, posting date, description, currency and either a debit or a credit. Enter a positive amount in the appropriate column. Include the invoice reference and vendor code when known. Similar amounts alone cannot establish a payment.
5. Choose the correct bank account and the actual period on the statement. Suggested dates come from the first and last transactions. The statement may include days with no activity. Check the printed period and adjust the dates before uploading.
6. Drop the file onto the upload area or use the file picker. Choose **Upload and preview**. Review the suggested columns, correct mismatches and choose **Apply mapping**. Use the row and field messages to correct invalid data. For vendor errors, check Settings and use the exact active code.
7. Review possible duplicate invoices before acknowledging them. For a statement, choose **Partial or uncertain** unless you can confirm that all payments for the full period are present. Only attest complete coverage when true.
8. Choose **Confirm import** once. Check the receipt and the number of records saved. Large files can continue processing. Reopen the import from history to check progress.

![Import preview](performance/final/preview.png)

## Reconcile and check the totals

Select a confirmed invoice file and bank statement. Choose **Run reconciliation**. You can return to the run history after refreshing. Select **Evidence** to compare source records. The Overview shows workspace activity. A report covers a selected completed run, so its totals can differ from the entire workspace.

![Financial overview](performance/final/overview-live.png)

| Result | What to do |
|---|---|
| Matched | Check the confirmed allocation against the invoice and payment. |
| Amount mismatch | Compare the two amounts. A negative difference means the bank amount is smaller. |
| Duplicate candidate | Check for repeated invoice references before taking action. |
| Pending reconciliation | Check the due date and whether you have complete statement coverage. |
| Missing payment | Check an overdue invoice with no identified payment in the confirmed period. |
| Unmatched transaction | Investigate the bank reference and narration. |
| Manual review | Review ambiguous references, credits or conflicting evidence. |

## Investigate a discrepancy

Open **Exceptions**. Search for the vendor or reference. Filter by category, investigation status or date. Select the case and compare the evidence. Start review and save your findings. Enter a clear reason of at least 15 characters before confirming resolution. Reopen a case if new evidence arrives. Review the history to see who acted and when.

**Resolving an investigation never pays an invoice or changes the original mismatch.** Refer actual payment corrections to the authorized finance team.

![Investigation history](performance/final/resolution.png)

## Download a report

Open **Reports**. Check the selected run, period, bank account and filters. Dates select the statement cutoff. Debits, credits, invoice value, confirmed allocations and discrepancies are separate measures. Never add them together. Choose **Download CSV** for the filtered records or **Print summary** for a printable view. Narrow the filters when more than 2,000 rows match. Store downloads only in approved secure locations.

![Run report](performance/final/report.png)

## Common problems

- **Cannot sign in** — Check your work email, password and workspace. Ask your administrator for secure account recovery. Never send a password or statement in a support message.
- **Wrong columns or invalid amount** — Correct the mapping or source file. Preview again before confirming.
- **File already exists** — Check the earlier receipt. Renaming the file does not create a new import.
- **Overlapping dates** — Check the account and existing confirmed statement periods. Obtain a non-overlapping file without omitting any transactions.
- **Connection interrupted** — Use **Try again** for reads. After saving, refresh and inspect history first. If an import is still processing, wait. If it remains a ready draft, review it again before confirming.
- **Another person changed a record** — Refresh, read the latest history and decide whether any further change is needed.
