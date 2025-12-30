/**
 * Entity Deduplication Module
 * 
 * Functions to find and merge duplicate entities in the knowledge graph.
 */

import { mutation, query, action, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { api, internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";

// ============================================
// QUERIES
// ============================================

/**
 * List all entities with pagination for batch processing
 */
export const listEntities = query({
    args: {
        paginationOpts: v.object({
            numItems: v.number(),
            cursor: v.union(v.string(), v.null()),
        }),
    },
    handler: async (ctx, args) => {
        const result = await ctx.db
            .query("kg_entities")
            .paginate(args.paginationOpts);

        return {
            page: result.page.map((entity) => ({
                _id: entity._id,
                name: entity.name,
                type: entity.type,
                description: entity.description,
                hasEmbedding: !!entity.embedding,
                aliasCount: entity.metadata?.aliases?.length ?? 0,
                sourceDocCount: entity.sourceDocumentIds.length,
            })),
            continueCursor: result.continueCursor,
            isDone: result.isDone,
        };
    },
});

/**
 * Get entity by ID with full details
 */
export const getEntityById = internalQuery({
    args: { id: v.id("kg_entities") },
    handler: async (ctx, args) => {
        return await ctx.db.get(args.id);
    },
});

/**
 * Get entity with embedding for vector search (internal)
 */
export const getEntityWithEmbedding = internalQuery({
    args: { id: v.id("kg_entities") },
    handler: async (ctx, args) => {
        const entity = await ctx.db.get(args.id);
        if (!entity) return null;
        return {
            _id: entity._id,
            name: entity.name,
            type: entity.type,
            embedding: entity.embedding,
        };
    },
});

// ============================================
// VECTOR SEARCH FOR DUPLICATES
// ============================================

/**
 * Find similar entities using vector search
 */
export const findSimilarEntities = action({
    args: {
        entityId: v.id("kg_entities"),
        threshold: v.optional(v.number()), // Similarity threshold (default 0.9)
        limit: v.optional(v.number()),
    },
    handler: async (ctx, args): Promise<Array<{
        _id: Id<"kg_entities">;
        name: string;
        type: string;
        similarity: number;
    }>> => {
        const threshold = args.threshold ?? 0.9;
        const limit = args.limit ?? 10;

        // Get the entity with embedding using internal query
        const entity = await ctx.runQuery(internal.deduplication.getEntityWithEmbedding, {
            id: args.entityId
        });

        if (!entity || !entity.embedding) {
            return [];
        }

        // Vector search for similar entities
        const results = await ctx.vectorSearch("kg_entities", "by_embedding", {
            vector: entity.embedding,
            limit: limit + 1, // Include self
        });

        // Filter results
        const similar: Array<{
            _id: Id<"kg_entities">;
            name: string;
            type: string;
            similarity: number;
        }> = [];

        for (const result of results) {
            // Skip self
            if (result._id === args.entityId) continue;

            // Skip below threshold
            if (result._score < threshold) continue;

            // Get entity details
            const similarEntity = await ctx.runQuery(internal.deduplication.getEntityWithEmbedding, {
                id: result._id
            });

            if (similarEntity) {
                similar.push({
                    _id: similarEntity._id,
                    name: similarEntity.name,
                    type: similarEntity.type,
                    similarity: result._score,
                });
            }
        }

        return similar;
    },
});

// ============================================
// MERGE OPERATIONS
// ============================================

/**
 * Merge a duplicate entity into a primary entity
 * - Combines sourceDocumentIds
 * - Adds duplicate name as alias
 * - Updates relationships to point to primary
 * - Updates document-entity links
 * - Deletes the duplicate
 */
export const mergeEntities = mutation({
    args: {
        primaryId: v.id("kg_entities"),
        duplicateId: v.id("kg_entities"),
    },
    handler: async (ctx, args) => {
        const { primaryId, duplicateId } = args;

        // Get both entities
        const primary = await ctx.db.get(primaryId);
        const duplicate = await ctx.db.get(duplicateId);

        if (!primary || !duplicate) {
            throw new Error("Entity not found");
        }

        // 1. Merge sourceDocumentIds (deduplicated)
        const allDocIds = [...new Set([
            ...primary.sourceDocumentIds,
            ...duplicate.sourceDocumentIds,
        ])];

        // 2. Merge aliases
        const existingAliases = primary.metadata?.aliases ?? [];
        const duplicateAliases = duplicate.metadata?.aliases ?? [];
        const allAliases = [...new Set([
            ...existingAliases,
            ...duplicateAliases,
            duplicate.name, // Add duplicate's name as alias
        ])].filter(alias => alias !== primary.name); // Don't include primary name as alias

        // 3. Update primary entity
        await ctx.db.patch(primaryId, {
            sourceDocumentIds: allDocIds,
            metadata: {
                ...primary.metadata,
                aliases: allAliases,
            },
            updatedAt: Date.now(),
        });

        // 4. Update relationships where duplicate is source
        const sourceRelationships = await ctx.db
            .query("kg_relationships")
            .withIndex("by_source", (q) => q.eq("sourceEntityId", duplicateId))
            .collect();

        for (const rel of sourceRelationships) {
            // Check if relationship already exists with primary
            const existingRel = await ctx.db
                .query("kg_relationships")
                .withIndex("by_source", (q) => q.eq("sourceEntityId", primaryId))
                .filter((q) => q.eq(q.field("targetEntityId"), rel.targetEntityId))
                .filter((q) => q.eq(q.field("type"), rel.type))
                .first();

            if (existingRel) {
                // Merge by taking max strength
                await ctx.db.patch(existingRel._id, {
                    strength: Math.max(existingRel.strength, rel.strength),
                });
                await ctx.db.delete(rel._id);
            } else {
                // Update to point to primary
                await ctx.db.patch(rel._id, {
                    sourceEntityId: primaryId,
                });
            }
        }

        // 5. Update relationships where duplicate is target
        const targetRelationships = await ctx.db
            .query("kg_relationships")
            .withIndex("by_target", (q) => q.eq("targetEntityId", duplicateId))
            .collect();

        for (const rel of targetRelationships) {
            // Check if relationship already exists with primary
            const existingRel = await ctx.db
                .query("kg_relationships")
                .withIndex("by_target", (q) => q.eq("targetEntityId", primaryId))
                .filter((q) => q.eq(q.field("sourceEntityId"), rel.sourceEntityId))
                .filter((q) => q.eq(q.field("type"), rel.type))
                .first();

            if (existingRel) {
                // Merge by taking max strength
                await ctx.db.patch(existingRel._id, {
                    strength: Math.max(existingRel.strength, rel.strength),
                });
                await ctx.db.delete(rel._id);
            } else {
                // Update to point to primary
                await ctx.db.patch(rel._id, {
                    targetEntityId: primaryId,
                });
            }
        }

        // 6. Update document-entity links
        const docLinks = await ctx.db
            .query("kg_document_entities")
            .withIndex("by_entity", (q) => q.eq("entityId", duplicateId))
            .collect();

        for (const link of docLinks) {
            // Check if link already exists with primary
            const existingLink = await ctx.db
                .query("kg_document_entities")
                .withIndex("by_entity", (q) => q.eq("entityId", primaryId))
                .filter((q) => q.eq(q.field("documentId"), link.documentId))
                .first();

            if (existingLink) {
                // Merge by summing mentions
                await ctx.db.patch(existingLink._id, {
                    mentions: existingLink.mentions + link.mentions,
                });
                await ctx.db.delete(link._id);
            } else {
                // Update to point to primary
                await ctx.db.patch(link._id, {
                    entityId: primaryId,
                });
            }
        }

        // 7. Delete the duplicate entity
        await ctx.db.delete(duplicateId);

        return {
            success: true,
            mergedInto: primaryId,
            deletedEntity: duplicate.name,
            newAliasCount: allAliases.length,
            newDocCount: allDocIds.length,
        };
    },
});

/**
 * Count entities with pagination (internal query)
 */
export const countEntitiesPage = internalQuery({
    args: {
        cursor: v.union(v.string(), v.null()),
    },
    handler: async (ctx, args) => {
        const result = await ctx.db
            .query("kg_entities")
            .paginate({ numItems: 200, cursor: args.cursor });

        const typeCount: Record<string, number> = {};
        let withEmbedding = 0;

        for (const entity of result.page) {
            typeCount[entity.type] = (typeCount[entity.type] ?? 0) + 1;
            if (entity.embedding && entity.embedding.length > 0) {
                withEmbedding++;
            }
        }

        return {
            count: result.page.length,
            withEmbedding,
            typeCount,
            continueCursor: result.continueCursor,
            isDone: result.isDone,
        };
    },
});

/**
 * Count relationships with pagination (internal query)
 */
export const countRelationshipsPage = internalQuery({
    args: {
        cursor: v.union(v.string(), v.null()),
    },
    handler: async (ctx, args) => {
        const result = await ctx.db
            .query("kg_relationships")
            .paginate({ numItems: 500, cursor: args.cursor });

        return {
            count: result.page.length,
            continueCursor: result.continueCursor,
            isDone: result.isDone,
        };
    },
});

/**
 * Get statistics about the knowledge graph
 * Uses action to call multiple paginated queries
 */
export const getStats = action({
    args: {},
    handler: async (ctx): Promise<{
        totalEntities: number;
        entitiesWithEmbedding: number;
        totalRelationships: number;
        entityTypes: Record<string, number>;
    }> => {
        const typeCount: Record<string, number> = {};
        let totalEntities = 0;
        let withEmbedding = 0;
        let totalRelationships = 0;

        // Count entities
        let entityCursor: string | null = null;
        let entityDone = false;

        while (!entityDone) {
            const result: {
                count: number;
                withEmbedding: number;
                typeCount: Record<string, number>;
                continueCursor: string;
                isDone: boolean;
            } = await ctx.runQuery(internal.deduplication.countEntitiesPage, {
                cursor: entityCursor,
            });

            totalEntities += result.count;
            withEmbedding += result.withEmbedding;

            // Merge type counts
            for (const [type, count] of Object.entries(result.typeCount)) {
                typeCount[type] = (typeCount[type] ?? 0) + (count as number);
            }

            entityCursor = result.continueCursor;
            entityDone = result.isDone;
        }

        // Count relationships
        let relCursor: string | null = null;
        let relDone = false;

        while (!relDone) {
            const result: {
                count: number;
                continueCursor: string;
                isDone: boolean;
            } = await ctx.runQuery(internal.deduplication.countRelationshipsPage, {
                cursor: relCursor,
            });

            totalRelationships += result.count;
            relCursor = result.continueCursor;
            relDone = result.isDone;
        }

        return {
            totalEntities,
            entitiesWithEmbedding: withEmbedding,
            totalRelationships,
            entityTypes: typeCount,
        };
    },
});
