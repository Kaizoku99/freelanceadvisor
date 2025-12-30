import { mutation, query, action } from "./_generated/server";
import { v } from "convex/values";
import { Id } from "./_generated/dataModel";
import { api } from "./_generated/api";

// ============================================
// VISIBILITY CHANNELS (Section 2 of PDF)
// ============================================

// Add or update a visibility channel
export const upsertChannel = mutation({
    args: {
        id: v.optional(v.id("visibility_channels")),
        platform: v.string(),
        handle: v.optional(v.string()),
        frequency: v.string(),
        contentType: v.string(),
        notes: v.optional(v.string()),
    },
    handler: async (ctx, args): Promise<Id<"visibility_channels">> => {
        const now = Date.now();

        if (args.id) {
            // Update existing
            await ctx.db.patch(args.id, {
                platform: args.platform,
                handle: args.handle,
                frequency: args.frequency,
                contentType: args.contentType,
                notes: args.notes,
                updatedAt: now,
            });
            return args.id;
        } else {
            // Create new
            return await ctx.db.insert("visibility_channels", {
                platform: args.platform,
                handle: args.handle,
                frequency: args.frequency,
                contentType: args.contentType,
                notes: args.notes,
                createdAt: now,
                updatedAt: now,
            });
        }
    },
});

// Get all channels
export const getChannels = query({
    args: {},
    handler: async (ctx) => {
        return await ctx.db.query("visibility_channels").collect();
    },
});

// Delete a channel
export const deleteChannel = mutation({
    args: { id: v.id("visibility_channels") },
    handler: async (ctx, args) => {
        await ctx.db.delete(args.id);
    },
});

// ============================================
// WEEKLY LOGS (Section 3 of PDF)
// ============================================

// Log weekly activity for a channel
export const logWeekly = mutation({
    args: {
        weekStart: v.string(), // ISO date for Monday of the week
        channelId: v.id("visibility_channels"),
        postsCreated: v.number(),
        engagement: v.optional(v.string()),
        reach: v.optional(v.number()),
        notes: v.optional(v.string()),
    },
    handler: async (ctx, args): Promise<Id<"visibility_weekly_logs">> => {
        return await ctx.db.insert("visibility_weekly_logs", {
            weekStart: args.weekStart,
            channelId: args.channelId,
            postsCreated: args.postsCreated,
            engagement: args.engagement,
            reach: args.reach,
            notes: args.notes,
            createdAt: Date.now(),
        });
    },
});

// Get weekly logs for a specific week
export const getWeeklyLogs = query({
    args: { weekStart: v.string() },
    handler: async (ctx, args) => {
        return await ctx.db
            .query("visibility_weekly_logs")
            .withIndex("by_week", (q) => q.eq("weekStart", args.weekStart))
            .collect();
    },
});

// Get all weekly logs
export const getAllWeeklyLogs = query({
    args: { limit: v.optional(v.number()) },
    handler: async (ctx, args) => {
        return await ctx.db
            .query("visibility_weekly_logs")
            .order("desc")
            .take(args.limit ?? 100);
    },
});

// ============================================
// MONTHLY INSIGHTS (Section 4 of PDF)
// ============================================

// Log monthly insights
export const logMonthlyInsight = mutation({
    args: {
        month: v.string(), // YYYY-MM format
        totalPosts: v.number(),
        topPerformingContent: v.optional(v.string()),
        lessonsLearned: v.optional(v.string()),
        nextMonthFocus: v.optional(v.string()),
    },
    handler: async (ctx, args): Promise<Id<"visibility_monthly_insights">> => {
        // Check if insight for this month already exists
        const existing = await ctx.db
            .query("visibility_monthly_insights")
            .withIndex("by_month", (q) => q.eq("month", args.month))
            .first();

        if (existing) {
            // Update existing
            await ctx.db.patch(existing._id, {
                totalPosts: args.totalPosts,
                topPerformingContent: args.topPerformingContent,
                lessonsLearned: args.lessonsLearned,
                nextMonthFocus: args.nextMonthFocus,
            });
            return existing._id;
        } else {
            // Create new
            return await ctx.db.insert("visibility_monthly_insights", {
                month: args.month,
                totalPosts: args.totalPosts,
                topPerformingContent: args.topPerformingContent,
                lessonsLearned: args.lessonsLearned,
                nextMonthFocus: args.nextMonthFocus,
                createdAt: Date.now(),
            });
        }
    },
});

// Get monthly insight
export const getMonthlyInsight = query({
    args: { month: v.string() },
    handler: async (ctx, args) => {
        return await ctx.db
            .query("visibility_monthly_insights")
            .withIndex("by_month", (q) => q.eq("month", args.month))
            .first();
    },
});

// Get all monthly insights
export const getAllMonthlyInsights = query({
    args: { limit: v.optional(v.number()) },
    handler: async (ctx, args) => {
        return await ctx.db
            .query("visibility_monthly_insights")
            .order("desc")
            .take(args.limit ?? 12);
    },
});

// ============================================
// CONVERSIONS (Section 5 of PDF)
// ============================================

// Log a conversion
export const addConversion = mutation({
    args: {
        date: v.string(),
        source: v.string(),
        type: v.string(),
        value: v.optional(v.number()),
        notes: v.optional(v.string()),
    },
    handler: async (ctx, args): Promise<Id<"visibility_conversions">> => {
        return await ctx.db.insert("visibility_conversions", {
            date: args.date,
            source: args.source,
            type: args.type,
            value: args.value,
            notes: args.notes,
            createdAt: Date.now(),
        });
    },
});

// Get conversions by date range
export const getConversions = query({
    args: {
        startDate: v.optional(v.string()),
        endDate: v.optional(v.string()),
        limit: v.optional(v.number()),
    },
    handler: async (ctx, args) => {
        let query = ctx.db.query("visibility_conversions").withIndex("by_date");

        const results = await query.order("desc").take(args.limit ?? 100);

        // Filter by date range if provided
        if (args.startDate || args.endDate) {
            return results.filter((c) => {
                if (args.startDate && c.date < args.startDate) return false;
                if (args.endDate && c.date > args.endDate) return false;
                return true;
            });
        }

        return results;
    },
});

// ============================================
// SUMMARY ACTION (For AI Context)
// ============================================

// Get a complete visibility summary for the AI
export const getSummary = action({
    args: {},
    handler: async (ctx): Promise<{
        channels: Array<{
            _id: string;
            platform: string;
            handle?: string;
            frequency: string;
            contentType: string;
            notes?: string;
        }>;
        recentWeeklyLogs: Array<{
            _id: string;
            weekStart: string;
            channelId: string;
            postsCreated: number;
            engagement?: string;
            reach?: number;
            notes?: string;
        }>;
        recentMonthlyInsights: Array<{
            _id: string;
            month: string;
            totalPosts: number;
            topPerformingContent?: string;
            lessonsLearned?: string;
            nextMonthFocus?: string;
        }>;
        recentConversions: Array<{
            _id: string;
            date: string;
            source: string;
            type: string;
            value?: number;
            notes?: string;
        }>;
    }> => {
        const [channels, recentWeeklyLogs, recentMonthlyInsights, recentConversions] = await Promise.all([
            ctx.runQuery(api.tracker.getChannels, {}),
            ctx.runQuery(api.tracker.getAllWeeklyLogs, { limit: 10 }),
            ctx.runQuery(api.tracker.getAllMonthlyInsights, { limit: 3 }),
            ctx.runQuery(api.tracker.getConversions, { limit: 10 }),
        ]);

        return {
            channels,
            recentWeeklyLogs,
            recentMonthlyInsights,
            recentConversions,
        };
    },
});
