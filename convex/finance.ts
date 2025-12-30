import { mutation, query, action } from "./_generated/server";
import { v } from "convex/values";
import { api } from "./_generated/api";

// ============================================
// INVOICE MANAGEMENT
// ============================================

// Generate next invoice number
export const getNextInvoiceNumber = query({
    args: {},
    handler: async (ctx) => {
        const invoices = await ctx.db.query("invoices").order("desc").take(1);

        if (invoices.length === 0) {
            return "INV-0001";
        }

        const lastNumber = invoices[0].invoiceNumber;
        const numPart = parseInt(lastNumber.replace("INV-", "")) || 0;
        return `INV-${String(numPart + 1).padStart(4, "0")}`;
    },
});

// Create a new invoice
export const createInvoice = mutation({
    args: {
        customerId: v.id("customers"),
        projectId: v.optional(v.id("projects")),
        issueDate: v.optional(v.string()),
        dueDate: v.optional(v.string()),
        lineItems: v.array(v.object({
            description: v.string(),
            quantity: v.number(),
            rate: v.number(),
            amount: v.number(),
        })),
        taxRate: v.optional(v.number()),
        currency: v.optional(v.string()),
        notes: v.optional(v.string()),
        paymentTerms: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        const now = Date.now();
        const today = new Date().toISOString().split("T")[0];

        // Generate invoice number
        const invoices = await ctx.db.query("invoices").order("desc").take(1);
        let invoiceNumber = "INV-0001";
        if (invoices.length > 0) {
            const numPart = parseInt(invoices[0].invoiceNumber.replace("INV-", "")) || 0;
            invoiceNumber = `INV-${String(numPart + 1).padStart(4, "0")}`;
        }

        // Calculate totals
        const subtotal = args.lineItems.reduce((sum, item) => sum + item.amount, 0);
        const taxAmount = args.taxRate ? subtotal * (args.taxRate / 100) : 0;
        const total = subtotal + taxAmount;

        // Default due date is 30 days from issue
        const issueDate = args.issueDate ?? today;
        const defaultDueDate = new Date(issueDate);
        defaultDueDate.setDate(defaultDueDate.getDate() + 30);
        const dueDate = args.dueDate ?? defaultDueDate.toISOString().split("T")[0];

        const id = await ctx.db.insert("invoices", {
            invoiceNumber,
            customerId: args.customerId,
            projectId: args.projectId,
            issueDate,
            dueDate,
            status: "draft",
            lineItems: args.lineItems,
            subtotal,
            taxRate: args.taxRate,
            taxAmount,
            total,
            currency: args.currency ?? "USD",
            notes: args.notes,
            paymentTerms: args.paymentTerms ?? "Net 30",
            createdAt: now,
            updatedAt: now,
        });

        return { success: true, id, invoiceNumber, total };
    },
});

// Update invoice status
export const updateStatus = mutation({
    args: {
        id: v.id("invoices"),
        status: v.union(v.literal("draft"), v.literal("sent"), v.literal("paid"), v.literal("overdue"), v.literal("cancelled")),
    },
    handler: async (ctx, args) => {
        const updates: Record<string, unknown> = {
            status: args.status,
            updatedAt: Date.now(),
        };

        if (args.status === "paid") {
            updates.paidAt = Date.now();
        }

        await ctx.db.patch(args.id, updates);
        return { success: true };
    },
});

// Get invoice by ID with customer details
export const get = query({
    args: { id: v.id("invoices") },
    handler: async (ctx, args) => {
        const invoice = await ctx.db.get(args.id);
        if (!invoice) return null;

        const customer = await ctx.db.get(invoice.customerId);
        let project = null;
        if (invoice.projectId) {
            project = await ctx.db.get(invoice.projectId);
        }

        return { ...invoice, customer, project };
    },
});

// List invoices with filters
export const list = query({
    args: {
        status: v.optional(v.union(v.literal("draft"), v.literal("sent"), v.literal("paid"), v.literal("overdue"), v.literal("cancelled"))),
        customerId: v.optional(v.id("customers")),
        limit: v.optional(v.number()),
    },
    handler: async (ctx, args) => {
        let invoices;

        if (args.status) {
            invoices = await ctx.db
                .query("invoices")
                .withIndex("by_status", (q) => q.eq("status", args.status!))
                .order("desc")
                .collect();
        } else if (args.customerId) {
            invoices = await ctx.db
                .query("invoices")
                .withIndex("by_customer", (q) => q.eq("customerId", args.customerId!))
                .order("desc")
                .collect();
        } else {
            invoices = await ctx.db.query("invoices").order("desc").collect();
        }

        if (args.limit) {
            invoices = invoices.slice(0, args.limit);
        }

        // Enrich with customer names
        const enrichedInvoices = await Promise.all(
            invoices.map(async (inv) => {
                const customer = await ctx.db.get(inv.customerId);
                return { ...inv, customerName: customer?.name ?? "Unknown" };
            })
        );

        return enrichedInvoices;
    },
});

// Get overdue invoices
export const getOverdue = query({
    args: {},
    handler: async (ctx) => {
        const today = new Date().toISOString().split("T")[0];

        const invoices = await ctx.db
            .query("invoices")
            .withIndex("by_status", (q) => q.eq("status", "sent"))
            .collect();

        const overdue = invoices.filter((inv) => inv.dueDate < today);

        // Enrich with customer info
        const enrichedOverdue = await Promise.all(
            overdue.map(async (inv) => {
                const customer = await ctx.db.get(inv.customerId);
                const daysOverdue = Math.floor(
                    (new Date().getTime() - new Date(inv.dueDate).getTime()) / (1000 * 60 * 60 * 24)
                );
                return { ...inv, customer, daysOverdue };
            })
        );

        return enrichedOverdue;
    },
});

// ============================================
// EXPENSE MANAGEMENT
// ============================================

// Log an expense
export const logExpense = mutation({
    args: {
        date: v.optional(v.string()),
        category: v.string(),
        description: v.string(),
        amount: v.number(),
        currency: v.optional(v.string()),
        vendor: v.optional(v.string()),
        receiptUrl: v.optional(v.string()),
        projectId: v.optional(v.id("projects")),
        customerId: v.optional(v.id("customers")),
        taxDeductible: v.optional(v.boolean()),
        notes: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        const today = new Date().toISOString().split("T")[0];

        const id = await ctx.db.insert("expenses", {
            date: args.date ?? today,
            category: args.category,
            description: args.description,
            amount: args.amount,
            currency: args.currency ?? "USD",
            vendor: args.vendor,
            receiptUrl: args.receiptUrl,
            projectId: args.projectId,
            customerId: args.customerId,
            taxDeductible: args.taxDeductible ?? true,
            notes: args.notes,
            createdAt: Date.now(),
        });

        return { success: true, id };
    },
});

// Get expenses by date range
export const getExpenses = query({
    args: {
        startDate: v.optional(v.string()),
        endDate: v.optional(v.string()),
        category: v.optional(v.string()),
        projectId: v.optional(v.id("projects")),
        limit: v.optional(v.number()),
    },
    handler: async (ctx, args) => {
        let expenses = await ctx.db.query("expenses").order("desc").collect();

        // Apply filters
        if (args.startDate) {
            expenses = expenses.filter((e) => e.date >= args.startDate!);
        }
        if (args.endDate) {
            expenses = expenses.filter((e) => e.date <= args.endDate!);
        }
        if (args.category) {
            expenses = expenses.filter((e) => e.category === args.category);
        }
        if (args.projectId) {
            expenses = expenses.filter((e) => e.projectId === args.projectId);
        }

        if (args.limit) {
            expenses = expenses.slice(0, args.limit);
        }

        return expenses;
    },
});

// Get expense categories with totals
export const getExpensesByCategory = query({
    args: {
        startDate: v.optional(v.string()),
        endDate: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        let expenses = await ctx.db.query("expenses").collect();

        if (args.startDate) {
            expenses = expenses.filter((e) => e.date >= args.startDate!);
        }
        if (args.endDate) {
            expenses = expenses.filter((e) => e.date <= args.endDate!);
        }

        // Group by category
        const byCategory: Record<string, { count: number; total: number }> = {};

        for (const expense of expenses) {
            if (!byCategory[expense.category]) {
                byCategory[expense.category] = { count: 0, total: 0 };
            }
            byCategory[expense.category].count++;
            byCategory[expense.category].total += expense.amount;
        }

        return Object.entries(byCategory).map(([category, data]) => ({
            category,
            ...data,
            total: Math.round(data.total * 100) / 100,
        }));
    },
});

// ============================================
// FINANCIAL SUMMARY
// ============================================

// Get comprehensive financial summary
export const getFinancialSummary = action({
    args: {
        startDate: v.optional(v.string()),
        endDate: v.optional(v.string()),
    },
    handler: async (ctx, args): Promise<{
        income: { total: number; pending: number; invoiceCount: number };
        expenses: { total: number; count: number };
        unbilledWork: { hours: number; amount: number; entries: number };
        netIncome: number;
        runway: string;
    }> => {
        // Get all invoices - explicitly type to break circular inference
        const invoices: Array<{
            status: string;
            total: number;
            customerName: string;
        }> = await ctx.runQuery(api.finance.list, {});

        // Get all expenses - explicitly type to break circular inference
        const expenses: Array<{
            amount: number;
            category: string;
            date: string;
        }> = await ctx.runQuery(api.finance.getExpenses, {
            startDate: args.startDate,
            endDate: args.endDate,
        });

        // Get unbilled time - explicitly type to break circular inference
        const unbilledTime: {
            summary: { totalHours: number; totalAmount: number; count: number };
        } = await ctx.runQuery(api.timeTracking.getUnbilled, {});

        // Calculate totals
        const paidInvoices = invoices.filter((i) => i.status === "paid");
        const unpaidInvoices = invoices.filter((i) => i.status === "sent" || i.status === "overdue");

        const totalIncome = paidInvoices.reduce((sum, i) => sum + i.total, 0);
        const pendingIncome = unpaidInvoices.reduce((sum, i) => sum + i.total, 0);
        const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
        const netIncome = totalIncome - totalExpenses;

        // Calculate runway (if average monthly expenses > 0)
        const monthlyExpenseAvg = totalExpenses / 3; // Assume 3 months of data
        const runway = monthlyExpenseAvg > 0
            ? Math.round(netIncome / monthlyExpenseAvg * 10) / 10
            : null;

        return {
            income: {
                total: Math.round(totalIncome * 100) / 100,
                pending: Math.round(pendingIncome * 100) / 100,
                invoiceCount: paidInvoices.length,
            },
            expenses: {
                total: Math.round(totalExpenses * 100) / 100,
                count: expenses.length,
            },
            unbilledWork: {
                hours: unbilledTime.summary.totalHours,
                amount: unbilledTime.summary.totalAmount,
                entries: unbilledTime.summary.count,
            },
            netIncome: Math.round(netIncome * 100) / 100,
            runway: runway ? `${runway} months` : "Unable to calculate",
        };
    },
});

// Calculate runway
export const calculateRunway = action({
    args: {
        monthsToAnalyze: v.optional(v.number()),
    },
    handler: async (ctx, args): Promise<{
        analysisperiod: string;
        monthlyAverages: { income: number; expenses: number; netIncome: number };
        currentSavings: number;
        runway: string;
        recommendation: string;
    }> => {
        const months = args.monthsToAnalyze ?? 3;

        // Calculate date range for analysis
        const endDate = new Date().toISOString().split("T")[0];
        const startDate = new Date();
        startDate.setMonth(startDate.getMonth() - months);
        const startDateStr = startDate.toISOString().split("T")[0];

        // Get financial data - explicitly type to break circular inference
        const invoices: Array<{
            status: string;
            total: number;
        }> = await ctx.runQuery(api.finance.list, {});
        const expenses: Array<{
            amount: number;
        }> = await ctx.runQuery(api.finance.getExpenses, {
            startDate: startDateStr,
            endDate,
        });

        // Calculate monthly averages
        const paidInvoices = invoices.filter((i) => i.status === "paid");
        const totalIncome = paidInvoices.reduce((sum, i) => sum + i.total, 0);
        const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);

        const monthlyIncomeAvg = totalIncome / months;
        const monthlyExpenseAvg = totalExpenses / months;
        const monthlyNetAvg = monthlyIncomeAvg - monthlyExpenseAvg;

        // Calculate current savings (net income so far)
        const currentSavings = totalIncome - totalExpenses;

        // Calculate runway
        let runwayMonths = 0;
        if (monthlyExpenseAvg > 0) {
            if (monthlyNetAvg >= 0) {
                runwayMonths = -1; // Sustainable (income >= expenses)
            } else {
                runwayMonths = Math.round((currentSavings / Math.abs(monthlyNetAvg)) * 10) / 10;
            }
        }

        return {
            analysisperiod: `${months} months`,
            monthlyAverages: {
                income: Math.round(monthlyIncomeAvg * 100) / 100,
                expenses: Math.round(monthlyExpenseAvg * 100) / 100,
                netIncome: Math.round(monthlyNetAvg * 100) / 100,
            },
            currentSavings: Math.round(currentSavings * 100) / 100,
            runway: runwayMonths === -1
                ? "Sustainable (income exceeds expenses)"
                : `${runwayMonths} months`,
            recommendation: monthlyNetAvg >= 0
                ? "Your income covers your expenses. Keep building your savings!"
                : runwayMonths < 3
                    ? "Warning: Low runway. Consider reducing expenses or finding new clients."
                    : runwayMonths < 6
                        ? "Caution: Monitor your runway. Aim for 6+ months of buffer."
                        : "Good runway. Keep diversifying your income sources.",
        };
    },
});
