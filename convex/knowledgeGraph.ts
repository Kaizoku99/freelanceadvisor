import { mutation, query, internalQuery, action } from "./_generated/server";
import { v } from "convex/values";
import { api, internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";
import { google } from "@ai-sdk/google";
import { embed } from "ai";

// ============================================
// ENTITY MANAGEMENT
// ============================================

export const createEntity = mutation({
    args: {
        name: v.string(),
        type: v.string(),
        description: v.optional(v.string()),
        embedding: v.optional(v.array(v.float64())),
        metadata: v.optional(v.object({
            aliases: v.optional(v.array(v.string())),
            attributes: v.optional(v.any()),
        })),
        sourceDocumentId: v.optional(v.id("documents")),
    },
    handler: async (ctx, args) => {
        // Check if entity already exists by name
        const existing = await ctx.db
            .query("kg_entities")
            .withIndex("by_name", (q) => q.eq("name", args.name))
            .first();

        if (existing) {
            // Update existing entity
            const newSourceIds = args.sourceDocumentId
                ? [...new Set([...existing.sourceDocumentIds, args.sourceDocumentId])]
                : existing.sourceDocumentIds;

            // Update aliases if provided
            let aliases = existing.metadata?.aliases;
            if (args.metadata?.aliases) {
                aliases = [...new Set([...(aliases || []), ...args.metadata.aliases])];
            }

            await ctx.db.patch(existing._id, {
                description: args.description ?? existing.description,
                embedding: args.embedding ?? existing.embedding,
                sourceDocumentIds: newSourceIds,
                metadata: {
                    ...existing.metadata,
                    ...args.metadata,
                    aliases,
                },
                updatedAt: Date.now(),
            });
            return existing._id;
        } else {
            // Create new entity
            return await ctx.db.insert("kg_entities", {
                name: args.name,
                type: args.type,
                description: args.description,
                embedding: args.embedding,
                metadata: args.metadata,
                sourceDocumentIds: args.sourceDocumentId ? [args.sourceDocumentId] : [],
                createdAt: Date.now(),
                updatedAt: Date.now(),
            });
        }
    },
});

export const getEntity = query({
    args: { id: v.id("kg_entities") },
    handler: async (ctx, args) => {
        return await ctx.db.get(args.id);
    },
});

export const getEntityByName = query({
    args: { name: v.string() },
    handler: async (ctx, args) => {
        return await ctx.db
            .query("kg_entities")
            .withIndex("by_name", (q) => q.eq("name", args.name))
            .first();
    },
});

// ============================================
// RELATIONSHIP MANAGEMENT
// ============================================

export const createRelationship = mutation({
    args: {
        sourceEntityId: v.id("kg_entities"),
        targetEntityId: v.id("kg_entities"),
        type: v.string(),
        strength: v.number(),
        context: v.optional(v.string()),
        sourceDocumentId: v.optional(v.id("documents")),
    },
    handler: async (ctx, args) => {
        // Check if relationship already exists
        // Note: We don't have a unique composite index, so we query by source
        const existing = await ctx.db
            .query("kg_relationships")
            .withIndex("by_source", (q) => q.eq("sourceEntityId", args.sourceEntityId))
            .filter((q) =>
                q.and(
                    q.eq(q.field("targetEntityId"), args.targetEntityId),
                    q.eq(q.field("type"), args.type)
                )
            )
            .first();

        if (existing) {
            // Update strength if better, or accumulate? For now, keep highest strength
            if (args.strength > existing.strength) {
                await ctx.db.patch(existing._id, {
                    strength: args.strength,
                    context: args.context ?? existing.context,
                });
            }
            return existing._id;
        } else {
            return await ctx.db.insert("kg_relationships", {
                sourceEntityId: args.sourceEntityId,
                targetEntityId: args.targetEntityId,
                type: args.type,
                strength: args.strength,
                context: args.context,
                sourceDocumentId: args.sourceDocumentId,
                createdAt: Date.now(),
            });
        }
    },
});

export const getRelationships = query({
    args: { entityId: v.id("kg_entities") },
    handler: async (ctx, args) => {
        // Get outgoing relationships
        const outgoing = await ctx.db
            .query("kg_relationships")
            .withIndex("by_source", (q) => q.eq("sourceEntityId", args.entityId))
            .collect();

        // Get incoming relationships
        const incoming = await ctx.db
            .query("kg_relationships")
            .withIndex("by_target", (q) => q.eq("targetEntityId", args.entityId))
            .collect();

        return { outgoing, incoming };
    },
});

// ============================================
// GRAPH TRAVERSAL & SEARCH
// ============================================

export const getEntityNeighbors = query({
    args: { entityId: v.id("kg_entities") },
    handler: async (ctx, args) => {
        // Get immediate neighbors (outgoing)
        const relationships = await ctx.db
            .query("kg_relationships")
            .withIndex("by_source", (q) => q.eq("sourceEntityId", args.entityId))
            .collect();

        if (relationships.length === 0) return [];

        // Fetch target entity details
        const neighbors = await Promise.all(
            relationships.map(async (rel) => {
                const entity = await ctx.db.get(rel.targetEntityId);
                return {
                    relationship: rel,
                    entity,
                };
            })
        );

        return neighbors.filter(n => n.entity !== null);
    },
});

export const searchEntities = action({
    args: {
        queryVector: v.array(v.float64()),
        limit: v.optional(v.number()),
        type: v.optional(v.string()),
    },
    handler: async (ctx, args): Promise<Array<{
        _id: Id<"kg_entities">;
        _creationTime: number;
        name: string;
        type: string;
        description?: string;
        embedding?: number[];
        metadata?: { aliases?: string[]; attributes?: unknown };
        sourceDocumentIds: Id<"documents">[];
        createdAt: number;
        updatedAt: number;
        _score: number;
    } | null>> => {
        const limit = args.limit ?? 10;

        let results;
        if (args.type) {
            // Filter by type if provided (this is an approximation as vector search doesn't support direct filtering in all Convex versions yet, 
            // but we can try to filter post-search or use a filtered index if available. 
            // Standard vector search:
            results = await ctx.vectorSearch("kg_entities", "by_embedding", {
                vector: args.queryVector,
                limit: limit * 2, // Fetch more to allow for filtering
            });
        } else {
            results = await ctx.vectorSearch("kg_entities", "by_embedding", {
                vector: args.queryVector,
                limit,
            });
        }

        // Fetch full entity details
        const entities = await Promise.all(
            results.map(async (r) => {
                const entity = await ctx.runQuery(api.knowledgeGraph.getEntity, { id: r._id });
                return entity ? { ...entity, _score: r._score } : null;
            })
        );

        // Filter by type if needed
        if (args.type) {
            return entities
                .filter((e): e is NonNullable<typeof e> => e !== null && e.type === args.type)
                .slice(0, limit);
        }

        return entities.filter((e): e is NonNullable<typeof e> => e !== null);
    },
});

/**
 * Search entities by text query (generates embedding and performs vector search)
 * This is more user-friendly than searchEntities which requires a pre-generated vector
 */
export const searchEntitiesByText = action({
    args: {
        query: v.string(),
        limit: v.optional(v.number()),
        type: v.optional(v.string()),
    },
    handler: async (ctx, args): Promise<Array<{
        _id: Id<"kg_entities">;
        name: string;
        type: string;
        description?: string;
        aliases?: string[];
        _score: number;
    }>> => {
        const limit = args.limit ?? 10;

        // Generate embedding from query text using Google's embedding model
        const { embedding } = await embed({
            model: google.textEmbeddingModel("text-embedding-004"),
            value: args.query,
        });

        // Perform vector search
        let results;
        if (args.type) {
            results = await ctx.vectorSearch("kg_entities", "by_embedding", {
                vector: embedding,
                limit: limit * 2, // Fetch more to allow for type filtering
            });
        } else {
            results = await ctx.vectorSearch("kg_entities", "by_embedding", {
                vector: embedding,
                limit,
            });
        }

        // Fetch full entity details
        const entities = await Promise.all(
            results.map(async (r) => {
                const entity = await ctx.runQuery(api.knowledgeGraph.getEntity, { id: r._id });
                if (!entity) return null;
                return {
                    _id: entity._id,
                    name: entity.name,
                    type: entity.type,
                    description: entity.description,
                    aliases: entity.metadata?.aliases,
                    _score: r._score,
                };
            })
        );

        // Filter nulls and by type if needed
        let filtered = entities.filter((e): e is NonNullable<typeof e> => e !== null);

        if (args.type) {
            filtered = filtered.filter(e => e.type === args.type).slice(0, limit);
        }

        return filtered;
    },
});

// ============================================
// DOCUMENT INTEGRATION
// ============================================

export const linkEntityToDocument = mutation({
    args: {
        documentId: v.id("documents"),
        entityId: v.id("kg_entities"),
        mentions: v.number(),
    },
    handler: async (ctx, args) => {
        const existing = await ctx.db
            .query("kg_document_entities")
            .withIndex("by_document", (q) => q.eq("documentId", args.documentId))
            .filter((q) => q.eq(q.field("entityId"), args.entityId))
            .first();

        if (existing) {
            // Update mention count
            await ctx.db.patch(existing._id, {
                mentions: args.mentions // or add? args.mentions + existing.mentions
            });
        } else {
            await ctx.db.insert("kg_document_entities", {
                documentId: args.documentId,
                entityId: args.entityId,
                mentions: args.mentions,
                createdAt: Date.now(),
            });
        }
    }
});

export const getEntitiesForDocument = query({
    args: { documentId: v.id("documents") },
    handler: async (ctx, args) => {
        const links = await ctx.db
            .query("kg_document_entities")
            .withIndex("by_document", (q) => q.eq("documentId", args.documentId))
            .collect();

        if (links.length === 0) return [];

        const entities = await Promise.all(
            links.map(async (link) => {
                const entity = await ctx.db.get(link.entityId);
                return entity;
            })
        );

        return entities.filter((e) => e !== null);
    },
});
