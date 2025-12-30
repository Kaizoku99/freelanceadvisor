import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

// ============================================
// PROJECT MANAGEMENT
// ============================================

// Create a new project
export const create = mutation({
    args: {
        name: v.string(),
        customerId: v.optional(v.id("customers")),
        description: v.optional(v.string()),
        status: v.optional(v.union(v.literal("active"), v.literal("completed"), v.literal("paused"), v.literal("cancelled"))),
        budget: v.optional(v.number()),
        currency: v.optional(v.string()),
        hourlyRate: v.optional(v.number()),
        startDate: v.optional(v.string()),
        endDate: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        const now = Date.now();

        const id = await ctx.db.insert("projects", {
            name: args.name,
            customerId: args.customerId,
            description: args.description,
            status: args.status ?? "active",
            budget: args.budget,
            currency: args.currency ?? "USD",
            hourlyRate: args.hourlyRate,
            startDate: args.startDate,
            endDate: args.endDate,
            createdAt: now,
            updatedAt: now,
        });

        return { success: true, id };
    },
});

// Update a project
export const update = mutation({
    args: {
        id: v.id("projects"),
        name: v.optional(v.string()),
        customerId: v.optional(v.id("customers")),
        description: v.optional(v.string()),
        status: v.optional(v.union(v.literal("active"), v.literal("completed"), v.literal("paused"), v.literal("cancelled"))),
        budget: v.optional(v.number()),
        currency: v.optional(v.string()),
        hourlyRate: v.optional(v.number()),
        startDate: v.optional(v.string()),
        endDate: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        const { id, ...updates } = args;

        const cleanUpdates = Object.fromEntries(
            Object.entries(updates).filter(([_, v]) => v !== undefined)
        );

        await ctx.db.patch(id, {
            ...cleanUpdates,
            updatedAt: Date.now(),
        });

        return { success: true };
    },
});

// Delete a project
export const remove = mutation({
    args: { id: v.id("projects") },
    handler: async (ctx, args) => {
        await ctx.db.delete(args.id);
        return { success: true };
    },
});

// Get a single project
export const get = query({
    args: { id: v.id("projects") },
    handler: async (ctx, args) => {
        const project = await ctx.db.get(args.id);
        if (!project) return null;

        // Get customer info if linked
        let customer = null;
        if (project.customerId) {
            customer = await ctx.db.get(project.customerId);
        }

        return { ...project, customer };
    },
});

// List projects with optional filters
export const list = query({
    args: {
        status: v.optional(v.union(v.literal("active"), v.literal("completed"), v.literal("paused"), v.literal("cancelled"))),
        customerId: v.optional(v.id("customers")),
        limit: v.optional(v.number()),
    },
    handler: async (ctx, args) => {
        let projects;

        if (args.status) {
            projects = await ctx.db
                .query("projects")
                .withIndex("by_status", (q) => q.eq("status", args.status!))
                .order("desc")
                .collect();
        } else if (args.customerId) {
            projects = await ctx.db
                .query("projects")
                .withIndex("by_customer", (q) => q.eq("customerId", args.customerId!))
                .order("desc")
                .collect();
        } else {
            projects = await ctx.db.query("projects").order("desc").collect();
        }

        if (args.limit) {
            projects = projects.slice(0, args.limit);
        }

        return projects;
    },
});

// Get active projects
export const getActive = query({
    args: {},
    handler: async (ctx) => {
        return await ctx.db
            .query("projects")
            .withIndex("by_status", (q) => q.eq("status", "active"))
            .order("desc")
            .collect();
    },
});

// Get project with time entries summary
export const getWithStats = query({
    args: { id: v.id("projects") },
    handler: async (ctx, args) => {
        const project = await ctx.db.get(args.id);
        if (!project) return null;

        // Get all time entries for this project
        const timeEntries = await ctx.db
            .query("time_entries")
            .withIndex("by_project", (q) => q.eq("projectId", args.id))
            .collect();

        const totalMinutes = timeEntries.reduce((sum, entry) => sum + entry.duration, 0);
        const totalAmount = timeEntries.reduce((sum, entry) => sum + entry.amount, 0);
        const billedMinutes = timeEntries
            .filter((e) => e.billed)
            .reduce((sum, entry) => sum + entry.duration, 0);
        const unbilledMinutes = totalMinutes - billedMinutes;

        return {
            ...project,
            stats: {
                totalHours: Math.round((totalMinutes / 60) * 100) / 100,
                billedHours: Math.round((billedMinutes / 60) * 100) / 100,
                unbilledHours: Math.round((unbilledMinutes / 60) * 100) / 100,
                totalAmount: Math.round(totalAmount * 100) / 100,
                entryCount: timeEntries.length,
            },
        };
    },
});
