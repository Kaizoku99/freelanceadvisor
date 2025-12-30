import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
    // Existing documents table for RAG
    documents: defineTable({
        title: v.string(),
        content: v.string(),
        url: v.string(),
        embedding: v.array(v.float64()),
        metadata: v.object({
            author: v.optional(v.string()),
            chunk_index: v.number(),
            total_chunks: v.number(),
        }),
    }).vectorIndex("by_embedding", {
        vectorField: "embedding",
        dimensions: 768,
    }).index("by_url", ["url"]),

    // Chat memory - stores conversation sessions
    chats: defineTable({
        title: v.optional(v.string()),
        createdAt: v.number(),
        updatedAt: v.number(),
    }).index("by_updated", ["updatedAt"]),

    // Messages - stores individual messages in a chat
    messages: defineTable({
        chatId: v.id("chats"),
        role: v.union(v.literal("user"), v.literal("assistant"), v.literal("system")),
        content: v.string(),
        createdAt: v.number(),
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
    }).index("by_chat", ["chatId"]),

    // Visibility Tracker - Channels (Section 2 of PDF)
    visibility_channels: defineTable({
        platform: v.string(), // e.g., "LinkedIn", "YouTube", "Newsletter"
        handle: v.optional(v.string()),
        frequency: v.string(), // e.g., "3x/week", "Daily"
        contentType: v.string(), // e.g., "Posts", "Videos", "Articles"
        notes: v.optional(v.string()),
        createdAt: v.number(),
        updatedAt: v.number(),
    }).index("by_platform", ["platform"]),

    // Visibility Tracker - Weekly Logs (Section 3 of PDF)
    visibility_weekly_logs: defineTable({
        weekStart: v.string(), // ISO date string for the Monday of the week
        channelId: v.id("visibility_channels"),
        postsCreated: v.number(),
        engagement: v.optional(v.string()), // e.g., "High", "Medium", "Low" or metrics
        reach: v.optional(v.number()),
        notes: v.optional(v.string()),
        createdAt: v.number(),
    }).index("by_week", ["weekStart"]).index("by_channel", ["channelId"]),

    // Visibility Tracker - Monthly Insights (Section 4 of PDF)
    visibility_monthly_insights: defineTable({
        month: v.string(), // e.g., "2025-01" (YYYY-MM format)
        totalPosts: v.number(),
        topPerformingContent: v.optional(v.string()),
        lessonsLearned: v.optional(v.string()),
        nextMonthFocus: v.optional(v.string()),
        createdAt: v.number(),
    }).index("by_month", ["month"]),

    // Visibility Tracker - Conversions (Section 5 of PDF)
    visibility_conversions: defineTable({
        date: v.string(), // ISO date string
        source: v.string(), // Which channel led to conversion
        type: v.string(), // e.g., "Lead", "Sale", "Booking", "Subscriber"
        value: v.optional(v.number()), // Monetary value if applicable
        notes: v.optional(v.string()),
        createdAt: v.number(),
    }).index("by_date", ["date"]).index("by_source", ["source"]),

    // ============================================
    // FREELANCE TOOLS - CUSTOMERS
    // ============================================
    customers: defineTable({
        name: v.string(),
        email: v.string(),
        phone: v.optional(v.string()),
        company: v.optional(v.string()),
        address: v.optional(v.string()),
        city: v.optional(v.string()),
        country: v.optional(v.string()),
        notes: v.optional(v.string()),
        createdAt: v.number(),
        updatedAt: v.number(),
    }).index("by_email", ["email"]).index("by_name", ["name"]),

    // ============================================
    // FREELANCE TOOLS - PROJECTS
    // ============================================
    projects: defineTable({
        name: v.string(),
        customerId: v.optional(v.id("customers")),
        description: v.optional(v.string()),
        status: v.union(v.literal("active"), v.literal("completed"), v.literal("paused"), v.literal("cancelled")),
        budget: v.optional(v.number()),
        currency: v.string(),
        hourlyRate: v.optional(v.number()),
        startDate: v.optional(v.string()),
        endDate: v.optional(v.string()),
        createdAt: v.number(),
        updatedAt: v.number(),
    }).index("by_customer", ["customerId"]).index("by_status", ["status"]),

    // ============================================
    // FREELANCE TOOLS - INVOICES
    // ============================================
    invoices: defineTable({
        invoiceNumber: v.string(),
        customerId: v.id("customers"),
        projectId: v.optional(v.id("projects")),
        issueDate: v.string(),
        dueDate: v.string(),
        status: v.union(v.literal("draft"), v.literal("sent"), v.literal("paid"), v.literal("overdue"), v.literal("cancelled")),
        lineItems: v.array(v.object({
            description: v.string(),
            quantity: v.number(),
            rate: v.number(),
            amount: v.number(),
        })),
        subtotal: v.number(),
        taxRate: v.optional(v.number()),
        taxAmount: v.optional(v.number()),
        total: v.number(),
        currency: v.string(),
        notes: v.optional(v.string()),
        paymentTerms: v.optional(v.string()),
        pdfUrl: v.optional(v.string()),
        paidAt: v.optional(v.number()),
        createdAt: v.number(),
        updatedAt: v.number(),
    }).index("by_customer", ["customerId"]).index("by_status", ["status"]).index("by_number", ["invoiceNumber"]),

    // ============================================
    // FREELANCE TOOLS - TIME ENTRIES
    // ============================================
    time_entries: defineTable({
        projectId: v.optional(v.id("projects")),
        customerId: v.optional(v.id("customers")),
        description: v.string(),
        date: v.string(), // YYYY-MM-DD
        startTime: v.optional(v.string()), // ISO datetime
        endTime: v.optional(v.string()), // ISO datetime
        duration: v.number(), // in minutes
        rate: v.number(), // hourly rate
        currency: v.string(),
        amount: v.number(), // calculated: (duration/60) * rate
        billed: v.boolean(),
        invoiceId: v.optional(v.id("invoices")),
        createdAt: v.number(),
    }).index("by_project", ["projectId"]).index("by_date", ["date"]).index("by_billed", ["billed"]),

    // ============================================
    // FREELANCE TOOLS - EXPENSES
    // ============================================
    expenses: defineTable({
        date: v.string(), // YYYY-MM-DD
        category: v.string(), // e.g., "Software", "Office Supplies", "Travel", "Equipment"
        description: v.string(),
        amount: v.number(),
        currency: v.string(),
        vendor: v.optional(v.string()),
        receiptUrl: v.optional(v.string()),
        projectId: v.optional(v.id("projects")),
        customerId: v.optional(v.id("customers")),
        taxDeductible: v.boolean(),
        notes: v.optional(v.string()),
        createdAt: v.number(),
    }).index("by_date", ["date"]).index("by_category", ["category"]).index("by_project", ["projectId"]),

    // ============================================
    // KNOWLEDGE GRAPH
    // ============================================

    // Knowledge Graph - Entities
    kg_entities: defineTable({
        name: v.string(),
        type: v.string(), // "person", "organization", "concept", "skill", "topic"
        description: v.optional(v.string()),
        embedding: v.optional(v.array(v.float64())),
        metadata: v.optional(v.object({
            aliases: v.optional(v.array(v.string())),
            attributes: v.optional(v.any()),
        })),
        sourceDocumentIds: v.array(v.id("documents")),
        createdAt: v.number(),
        updatedAt: v.number(),
    }).index("by_name", ["name"])
        .index("by_type", ["type"])
        .vectorIndex("by_embedding", { vectorField: "embedding", dimensions: 768 }),

    // Knowledge Graph - Relationships  
    kg_relationships: defineTable({
        sourceEntityId: v.id("kg_entities"),
        targetEntityId: v.id("kg_entities"),
        type: v.string(), // "related_to", "works_with", "mentions", "part_of"
        strength: v.number(), // 0-1 confidence score
        context: v.optional(v.string()),
        sourceDocumentId: v.optional(v.id("documents")),
        createdAt: v.number(),
    }).index("by_source", ["sourceEntityId"])
        .index("by_target", ["targetEntityId"])
        .index("by_type", ["type"]),

    // Knowledge Graph - Document Entity Links (for fast lookups)
    kg_document_entities: defineTable({
        documentId: v.id("documents"),
        entityId: v.id("kg_entities"),
        mentions: v.number(), // Count of mentions in doc
        createdAt: v.number(),
    }).index("by_document", ["documentId"])
        .index("by_entity", ["entityId"]),
});
