import { mutation, action, query, internalQuery } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { v } from "convex/values";
import { embed } from "ai";
import { google } from "@ai-sdk/google";
import { Doc, Id } from "./_generated/dataModel";

// Type for search results with score
type SearchResult = (Doc<"documents"> & { _score: number }) | null;

// Mutation to store a document
export const store = mutation({
    args: {
        title: v.string(),
        content: v.string(),
        url: v.string(),
        embedding: v.array(v.float64()),
        metadata: v.object({
            author: v.optional(v.string()),
            chunk_index: v.number(),
            total_chunks: v.number(),
        }),
    },
    handler: async (ctx, args): Promise<Id<"documents">> => {
        // Check if document with same URL already exists (using index)
        const existing = await ctx.db
            .query("documents")
            .withIndex("by_url", (q) => q.eq("url", args.url))
            .first();

        if (existing) {
            await ctx.db.patch(existing._id, args);
            return existing._id;
        } else {
            return await ctx.db.insert("documents", args);
        }
    },
});

// Action to perform vector similarity search
export const search = action({
    args: {
        query: v.string(),
        limit: v.optional(v.number()),
    },
    handler: async (ctx, args): Promise<SearchResult[]> => {
        // 1. Generate embedding for the query using Google AI
        const { embedding } = await embed({
            model: google.textEmbeddingModel('text-embedding-004'),
            value: args.query,
        });

        // 2. Perform vector search
        const results = await ctx.vectorSearch("documents", "by_embedding", {
            vector: embedding,
            limit: args.limit || 10,
        });

        // 3. Fetch the actual document content
        // Vector search returns IDs, we need to fetch the docs
        const documents: SearchResult[] = await Promise.all(
            results.map(async (result): Promise<SearchResult> => {
                const doc = await ctx.runQuery(api.documents.getById, { id: result._id });
                if (!doc) return null;
                return {
                    ...doc,
                    _score: result._score,
                };
            })
        );

        return documents.filter((doc): doc is NonNullable<SearchResult> => doc !== null);
    },
});

// Helper query to get document by ID (needed because actions can't directly query db)
export const getById = query({
    args: { id: v.id("documents") },
    handler: async (ctx, args) => {
        return await ctx.db.get(args.id);
    },
});

export const clearAll = mutation({
    args: {},
    handler: async (ctx) => {
        // Delete in very small batches to avoid memory limits
        // Each document has ~6KB embedding, so keep batches tiny
        let deleted = 0;
        let hasMore = true;

        while (hasMore) {
            // Only grab 10 at a time to stay well under memory limits
            const batch = await ctx.db.query("documents").take(10);
            if (batch.length === 0) {
                hasMore = false;
                break;
            }

            // Delete one at a time to minimize memory usage
            for (const doc of batch) {
                await ctx.db.delete(doc._id);
                deleted++;
            }
        }
        return { deleted };
    },
});

// Internal query to get a batch of URLs (without loading embeddings fully)
// Uses pagination to stay under memory limits
export const getUrlBatch = internalQuery({
    args: {
        cursor: v.union(v.string(), v.null()),
        numItems: v.number(),
    },
    handler: async (ctx, { cursor, numItems }) => {
        const result = await ctx.db
            .query("documents")
            .withIndex("by_url")
            .paginate({ numItems, cursor });

        // Only extract the URL field to minimize data transfer
        const urls = result.page.map(doc => doc.url);

        return {
            urls,
            continueCursor: result.continueCursor,
            isDone: result.isDone,
        };
    },
});

// Action to get all existing URLs (for incremental scraping)
// Uses paginated internal queries to handle large datasets
export const getAllUrls = action({
    args: {},
    handler: async (ctx): Promise<string[]> => {
        const urlSet = new Set<string>();
        let cursor: string | null = null;
        let isDone = false;

        // Fetch URLs in batches using internal query
        while (!isDone) {
            const batch: { urls: string[]; continueCursor: string; isDone: boolean } =
                await ctx.runQuery(internal.documents.getUrlBatch, {
                    cursor,
                    numItems: 500, // Fetch 500 at a time (only URL field, not embeddings)
                });

            for (const url of batch.urls) {
                // Extract base URL (remove chunk suffix like #chunk-1)
                const baseUrl = url.split('#')[0];
                urlSet.add(baseUrl);
            }

            cursor = batch.continueCursor;
            isDone = batch.isDone;
        }

        return Array.from(urlSet);
    },
});

// Query to check for duplicate URLs in the database
export const checkDuplicates = query({
    args: {},
    handler: async (ctx) => {
        // Fetch all documents using collect()
        const docs = await ctx.db
            .query("documents")
            .withIndex("by_url")
            .collect();

        // Count occurrences of each URL
        const urlCounts: Record<string, number> = {};
        for (const doc of docs) {
            urlCounts[doc.url] = (urlCounts[doc.url] || 0) + 1;
        }

        // Find duplicates
        const duplicates = Object.entries(urlCounts)
            .filter(([_, count]) => count > 1)
            .map(([url, count]) => ({ url, count }));

        const uniqueUrls = Object.keys(urlCounts).length;

        return {
            totalDocuments: docs.length,
            uniqueUrls,
            duplicateCount: duplicates.length,
            duplicates: duplicates.slice(0, 10), // Show first 10 duplicates
        };
    },
});

import { paginationOptsValidator } from "convex/server";

export const list = query({
    args: {
        paginationOpts: paginationOptsValidator,
    },
    handler: async (ctx, args) => {
        const result = await ctx.db
            .query("documents")
            .order("desc")
            .paginate(args.paginationOpts);

        // Check extraction status for each doc in the page
        const pageWithStatus = await Promise.all(
            result.page.map(async (doc) => {
                const entityLink = await ctx.db
                    .query("kg_document_entities")
                    .withIndex("by_document", (q) => q.eq("documentId", doc._id))
                    .first();

                // Return only needed fields
                return {
                    _id: doc._id,
                    title: doc.title,
                    url: doc.url,
                    hasEntities: !!entityLink,
                };
            })
        );

        return {
            ...result,
            page: pageWithStatus,
        };
    },
});
