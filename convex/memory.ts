import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { Id } from "./_generated/dataModel";

// ============================================
// CHAT MEMORY MUTATIONS & QUERIES
// ============================================

// Create a new chat session
export const createChat = mutation({
    args: {
        title: v.optional(v.string()),
    },
    handler: async (ctx, args): Promise<Id<"chats">> => {
        const now = Date.now();
        return await ctx.db.insert("chats", {
            title: args.title,
            createdAt: now,
            updatedAt: now,
        });
    },
});

// Get a chat by ID
export const getChat = query({
    args: { chatId: v.id("chats") },
    handler: async (ctx, args) => {
        return await ctx.db.get(args.chatId);
    },
});

// List all chats, ordered by most recently updated
export const listChats = query({
    args: {
        limit: v.optional(v.number()),
    },
    handler: async (ctx, args) => {
        return await ctx.db
            .query("chats")
            .withIndex("by_updated")
            .order("desc")
            .take(args.limit ?? 50);
    },
});

// Update chat title
export const updateChatTitle = mutation({
    args: {
        chatId: v.id("chats"),
        title: v.string(),
    },
    handler: async (ctx, args) => {
        await ctx.db.patch(args.chatId, {
            title: args.title,
            updatedAt: Date.now(),
        });
    },
});

// Delete a chat and all its messages
export const deleteChat = mutation({
    args: { chatId: v.id("chats") },
    handler: async (ctx, args) => {
        // Delete all messages in this chat
        const messages = await ctx.db
            .query("messages")
            .withIndex("by_chat", (q) => q.eq("chatId", args.chatId))
            .collect();

        for (const msg of messages) {
            await ctx.db.delete(msg._id);
        }

        // Delete the chat itself
        await ctx.db.delete(args.chatId);
    },
});

// ============================================
// MESSAGE MUTATIONS & QUERIES
// ============================================

// Add a message to a chat
export const addMessage = mutation({
    args: {
        chatId: v.id("chats"),
        role: v.union(v.literal("user"), v.literal("assistant"), v.literal("system")),
        content: v.string(),
        metadata: v.optional(v.object({
            citations: v.optional(v.array(v.object({
                title: v.string(),
                url: v.string(),
            }))),
            model: v.optional(v.string()),
            toolCalls: v.optional(v.array(v.object({
                name: v.string(),
                args: v.any(),
                result: v.optional(v.any()),
            }))),
        })),
    },
    handler: async (ctx, args): Promise<Id<"messages">> => {
        const now = Date.now();

        // Check if chat exists, if not this is an error
        const chat = await ctx.db.get(args.chatId);
        if (chat) {
            // Update the chat's updatedAt timestamp
            await ctx.db.patch(args.chatId, { updatedAt: now });
        }

        return await ctx.db.insert("messages", {
            chatId: args.chatId,
            role: args.role,
            content: args.content,
            createdAt: now,
            metadata: args.metadata,
        });
    },
});

// Get all messages for a chat
export const getMessages = query({
    args: { chatId: v.id("chats") },
    handler: async (ctx, args) => {
        return await ctx.db
            .query("messages")
            .withIndex("by_chat", (q) => q.eq("chatId", args.chatId))
            .collect();
    },
});

// Get the last N messages for a chat (for context window)
export const getRecentMessages = query({
    args: {
        chatId: v.id("chats"),
        limit: v.optional(v.number()),
    },
    handler: async (ctx, args) => {
        const messages = await ctx.db
            .query("messages")
            .withIndex("by_chat", (q) => q.eq("chatId", args.chatId))
            .collect();

        // Return last N messages (default 20)
        const limit = args.limit ?? 20;
        return messages.slice(-limit);
    },
});
