import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

// ============================================
// TIME TRACKING
// ============================================

// Log time manually
export const logTime = mutation({
    args: {
        projectId: v.optional(v.id("projects")),
        customerId: v.optional(v.id("customers")),
        description: v.string(),
        date: v.optional(v.string()), // YYYY-MM-DD, defaults to today
        duration: v.number(), // in minutes
        rate: v.optional(v.number()), // hourly rate
        currency: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        const now = Date.now();
        const today = new Date().toISOString().split("T")[0];

        // Get rate from project if not provided
        let rate = args.rate ?? 0;
        let currency = args.currency ?? "USD";

        if (args.projectId && !args.rate) {
            const project = await ctx.db.get(args.projectId);
            if (project?.hourlyRate) {
                rate = project.hourlyRate;
                currency = project.currency;
            }
        }

        const amount = (args.duration / 60) * rate;

        const id = await ctx.db.insert("time_entries", {
            projectId: args.projectId,
            customerId: args.customerId,
            description: args.description,
            date: args.date ?? today,
            duration: args.duration,
            rate,
            currency,
            amount,
            billed: false,
            createdAt: now,
        });

        return { success: true, id, amount };
    },
});

// Start a timer (creates entry with start time, no end time yet)
export const startTimer = mutation({
    args: {
        projectId: v.optional(v.id("projects")),
        customerId: v.optional(v.id("customers")),
        description: v.string(),
        rate: v.optional(v.number()),
        currency: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        const now = Date.now();
        const today = new Date().toISOString().split("T")[0];
        const startTime = new Date().toISOString();

        let rate = args.rate ?? 0;
        let currency = args.currency ?? "USD";

        if (args.projectId && !args.rate) {
            const project = await ctx.db.get(args.projectId);
            if (project?.hourlyRate) {
                rate = project.hourlyRate;
                currency = project.currency;
            }
        }

        const id = await ctx.db.insert("time_entries", {
            projectId: args.projectId,
            customerId: args.customerId,
            description: args.description,
            date: today,
            startTime,
            duration: 0,
            rate,
            currency,
            amount: 0,
            billed: false,
            createdAt: now,
        });

        return { success: true, id, startTime };
    },
});

// Stop a running timer
export const stopTimer = mutation({
    args: { id: v.id("time_entries") },
    handler: async (ctx, args) => {
        const entry = await ctx.db.get(args.id);
        if (!entry) {
            return { success: false, error: "Time entry not found" };
        }

        if (!entry.startTime) {
            return { success: false, error: "This entry was not started with a timer" };
        }

        if (entry.endTime) {
            return { success: false, error: "Timer already stopped" };
        }

        const endTime = new Date().toISOString();
        const startMs = new Date(entry.startTime).getTime();
        const endMs = new Date(endTime).getTime();
        const durationMinutes = Math.round((endMs - startMs) / 60000);
        const amount = (durationMinutes / 60) * entry.rate;

        await ctx.db.patch(args.id, {
            endTime,
            duration: durationMinutes,
            amount,
        });

        return {
            success: true,
            duration: durationMinutes,
            amount,
            formattedDuration: `${Math.floor(durationMinutes / 60)}h ${durationMinutes % 60}m`,
        };
    },
});

// Mark time entries as billed
export const markAsBilled = mutation({
    args: {
        ids: v.array(v.id("time_entries")),
        invoiceId: v.optional(v.id("invoices")),
    },
    handler: async (ctx, args) => {
        for (const id of args.ids) {
            await ctx.db.patch(id, {
                billed: true,
                invoiceId: args.invoiceId,
            });
        }
        return { success: true, count: args.ids.length };
    },
});

// Get time entries by date range
export const getByDateRange = query({
    args: {
        startDate: v.string(),
        endDate: v.string(),
        projectId: v.optional(v.id("projects")),
        billed: v.optional(v.boolean()),
    },
    handler: async (ctx, args) => {
        let entries = await ctx.db.query("time_entries").collect();

        // Filter by date range
        entries = entries.filter(
            (e) => e.date >= args.startDate && e.date <= args.endDate
        );

        // Filter by project if specified
        if (args.projectId) {
            entries = entries.filter((e) => e.projectId === args.projectId);
        }

        // Filter by billed status if specified
        if (args.billed !== undefined) {
            entries = entries.filter((e) => e.billed === args.billed);
        }

        return entries.sort((a, b) => b.date.localeCompare(a.date));
    },
});

// Get unbilled time entries
export const getUnbilled = query({
    args: {
        projectId: v.optional(v.id("projects")),
        customerId: v.optional(v.id("customers")),
    },
    handler: async (ctx, args) => {
        let entries = await ctx.db
            .query("time_entries")
            .withIndex("by_billed", (q) => q.eq("billed", false))
            .collect();

        if (args.projectId) {
            entries = entries.filter((e) => e.projectId === args.projectId);
        }

        if (args.customerId) {
            entries = entries.filter((e) => e.customerId === args.customerId);
        }

        const totalMinutes = entries.reduce((sum, e) => sum + e.duration, 0);
        const totalAmount = entries.reduce((sum, e) => sum + e.amount, 0);

        return {
            entries,
            summary: {
                count: entries.length,
                totalHours: Math.round((totalMinutes / 60) * 100) / 100,
                totalAmount: Math.round(totalAmount * 100) / 100,
            },
        };
    },
});

// Get running timers
export const getRunning = query({
    args: {},
    handler: async (ctx) => {
        const entries = await ctx.db.query("time_entries").collect();

        return entries.filter((e) => e.startTime && !e.endTime);
    },
});

// Delete a time entry
export const remove = mutation({
    args: { id: v.id("time_entries") },
    handler: async (ctx, args) => {
        await ctx.db.delete(args.id);
        return { success: true };
    },
});
