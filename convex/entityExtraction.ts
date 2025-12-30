import { action } from "./_generated/server";
import { v } from "convex/values";
import { api, internal } from "./_generated/api";
import { google } from "@ai-sdk/google";
import { generateObject, embed } from "ai";
import { z } from "zod";

// Define the schema for extracted entities
const EntitySchema = z.object({
    entities: z.array(z.object({
        name: z.string().describe("The name of the entity"),
        type: z.enum(["person", "organization", "concept", "skill", "topic"]).describe("The type of the entity"),
        description: z.string().describe("A brief description of the entity in the context of the document"),
        aliases: z.array(z.string()).optional().describe("Alternative names or aliases for the entity"),
    })),
    relationships: z.array(z.object({
        source: z.string().describe("Name of the source entity"),
        target: z.string().describe("Name of the target entity"),
        type: z.enum(["related_to", "works_with", "mentions", "part_of", "author_of", "uses"]).describe("The type of relationship"),
        context: z.string().describe("Context or explanation of the relationship"),
    })),
});

export const extractEntities = action({
    args: {
        documentId: v.id("documents"),
        text: v.optional(v.string()) // For testing or direct text extraction
    },
    handler: async (ctx, args): Promise<{ success: boolean; entities: number; relationships: number }> => {
        let text = args.text;

        // If document ID is provided, fetch the document content
        if (args.documentId && !text) {
            // We need to fetch the document. Since this is an action, we call a query.
            // Assuming api.documents.getById exists as per my analysis
            const doc: { content?: string } | null = await ctx.runQuery(api.documents.getById, { id: args.documentId });
            if (!doc) {
                throw new Error(`Document not found: ${args.documentId}`);
            }
            text = doc.content;
        }

        if (!text) {
            throw new Error("No text provided for extraction");
        }

        // Truncate text if too long (Gemini has a large window but good to be safe/efficient)
        // Keep first 30k chars for now
        const truncatedText = text.slice(0, 30000);

        // 1. Extract entities and relationships using Gemini
        const { object } = await generateObject({
            model: google("gemini-2.5-flash"), // Use current model
            schema: EntitySchema,
            prompt: `Analyze the following text and extract key entities (persons, organizations, concepts, skills, topics) and their relationships. 
      Focus on the most important entities that would be useful for a knowledge graph.
      
      Text:
      ${truncatedText}`,
        });

        console.log(`Extracted ${object.entities.length} entities and ${object.relationships.length} relationships`);

        // 2. Process extracted entities
        const entityIdMap = new Map<string, any>(); // Name -> EntityId

        for (const entity of object.entities) {
            // Generate embedding for the entity name + description
            const { embedding } = await embed({
                model: google.textEmbeddingModel("text-embedding-004"),
                value: `${entity.name}: ${entity.description}`,
            });

            // Create or update entity
            const entityId = await ctx.runMutation(api.knowledgeGraph.createEntity, {
                name: entity.name,
                type: entity.type,
                description: entity.description,
                embedding,
                metadata: {
                    aliases: entity.aliases,
                },
                sourceDocumentId: args.documentId,
            });

            entityIdMap.set(entity.name, entityId);

            // Also map aliases to the same ID for relationship resolution
            if (entity.aliases) {
                for (const alias of entity.aliases) {
                    entityIdMap.set(alias, entityId);
                }
            }

            // Link to document
            if (args.documentId) {
                await ctx.runMutation(api.knowledgeGraph.linkEntityToDocument, {
                    documentId: args.documentId,
                    entityId,
                    mentions: 1, // Default to 1 for now
                });
            }
        }

        // 3. Process relationships
        for (const rel of object.relationships) {
            const sourceId = entityIdMap.get(rel.source);
            const targetId = entityIdMap.get(rel.target);

            if (sourceId && targetId && sourceId !== targetId) {
                await ctx.runMutation(api.knowledgeGraph.createRelationship, {
                    sourceEntityId: sourceId,
                    targetEntityId: targetId,
                    type: rel.type,
                    strength: 0.8, // Default high confidence for extracted rels
                    context: rel.context,
                    sourceDocumentId: args.documentId,
                });
            }
        }

        return {
            success: true,
            entities: object.entities.length,
            relationships: object.relationships.length,
        };
    },
});

// Batch extraction for all documents
export const extractAllEntities = action({
    args: {
        skipProcessed: v.optional(v.boolean()), // Skip docs that already have entities
    },
    handler: async (ctx, args): Promise<{ total: number; processed: number; skipped: number; failed: number; errors: string[] }> => {
        const skipProcessed = args.skipProcessed ?? true;

        // Get all documents
        const response: { page: Array<{ _id: any; title?: string; hasEntities?: boolean }> } = await ctx.runQuery(api.documents.list, {
            paginationOpts: { numItems: 500, cursor: null }
        });
        const documents = response.page;

        const results = {
            total: documents.length,
            processed: 0,
            skipped: 0,
            failed: 0,
            errors: [] as string[],
        };

        for (const doc of documents) {
            // Skip if already processed and skipProcessed is true
            if (skipProcessed && doc.hasEntities) {
                results.skipped++;
                console.log(`Skipping already processed: ${doc.title}`);
                continue;
            }

            try {
                console.log(`Processing: ${doc.title}`);

                // Call the single document extraction
                await ctx.runAction(api.entityExtraction.extractEntities, {
                    documentId: doc._id,
                });

                results.processed++;
                console.log(`✓ Completed: ${doc.title}`);
            } catch (error) {
                results.failed++;
                const errorMsg = error instanceof Error ? error.message : String(error);
                results.errors.push(`${doc.title}: ${errorMsg}`);
                console.error(`✗ Failed: ${doc.title} - ${errorMsg}`);
            }
        }

        return results;
    },
});
