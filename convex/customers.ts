import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

// ============================================
// CUSTOMER MANAGEMENT
// ============================================

// Create a new customer
export const create = mutation({
    args: {
        name: v.string(),
        email: v.string(),
        phone: v.optional(v.string()),
        company: v.optional(v.string()),
        address: v.optional(v.string()),
        city: v.optional(v.string()),
        country: v.optional(v.string()),
        notes: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        const now = Date.now();

        // Check if customer with email already exists
        const existing = await ctx.db
            .query("customers")
            .withIndex("by_email", (q) => q.eq("email", args.email))
            .first();

        if (existing) {
            return { success: false, error: "Customer with this email already exists", id: existing._id };
        }

        const id = await ctx.db.insert("customers", {
            ...args,
            createdAt: now,
            updatedAt: now,
        });

        return { success: true, id };
    },
});

// Update a customer
export const update = mutation({
    args: {
        id: v.id("customers"),
        name: v.optional(v.string()),
        email: v.optional(v.string()),
        phone: v.optional(v.string()),
        company: v.optional(v.string()),
        address: v.optional(v.string()),
        city: v.optional(v.string()),
        country: v.optional(v.string()),
        notes: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        const { id, ...updates } = args;

        // Remove undefined values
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

// Delete a customer
export const remove = mutation({
    args: { id: v.id("customers") },
    handler: async (ctx, args) => {
        await ctx.db.delete(args.id);
        return { success: true };
    },
});

// Get a single customer by ID
export const get = query({
    args: { id: v.id("customers") },
    handler: async (ctx, args) => {
        return await ctx.db.get(args.id);
    },
});

// Get customer by email
export const getByEmail = query({
    args: { email: v.string() },
    handler: async (ctx, args) => {
        return await ctx.db
            .query("customers")
            .withIndex("by_email", (q) => q.eq("email", args.email))
            .first();
    },
});

// List all customers
export const list = query({
    args: {
        limit: v.optional(v.number()),
    },
    handler: async (ctx, args) => {
        const query = ctx.db.query("customers").order("desc");

        if (args.limit) {
            return await query.take(args.limit);
        }

        return await query.collect();
    },
});

// Search customers by name
export const search = query({
    args: { searchTerm: v.string() },
    handler: async (ctx, args) => {
        const customers = await ctx.db.query("customers").collect();
        const term = args.searchTerm.toLowerCase();

        return customers.filter(
            (c) =>
                c.name.toLowerCase().includes(term) ||
                c.email.toLowerCase().includes(term) ||
                c.company?.toLowerCase().includes(term)
        );
    },
});
