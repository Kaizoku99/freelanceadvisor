import { tool } from 'ai';
import { z } from 'zod';
import { ConvexHttpClient } from 'convex/browser';
import { api } from '../../convex/_generated/api';

// Initialize Convex client
const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

// Helper to format relationship output
const formatRelationship = (rel: any, entityName: string) => {
    return `- ${rel.relationship.type.replace('_', ' ')} ${rel.entity.name} (${rel.entity.type})`;
};

export const knowledgeGraphTools = {
    // 1. Explore related concepts
    explore_knowledge_graph: tool({
        description: "Explore the knowledge graph to find related concepts, people, or organizations. Use this when the user asks broad questions about a topic or wants to know what's connected to something.",
        inputSchema: z.object({
            query: z.string().describe("The concept or entity name to start exploring from"),
            type: z.enum(["person", "organization", "concept", "skill", "topic"]).optional().describe("Filter by entity type"),
        }),
        execute: async ({ query, type }) => {
            console.log(`Exploring KG for: ${query}`);

            // First, try exact name match
            let entity = await convex.query(api.knowledgeGraph.getEntityByName, { name: query });

            // If no exact match, use vector search to find semantically similar entities
            if (!entity) {
                console.log(`No exact match for "${query}", trying vector search...`);
                const searchResults = await convex.action(api.knowledgeGraph.searchEntitiesByText, {
                    query: query,
                    limit: 5,
                    type: type,
                });

                if (searchResults.length === 0) {
                    return `Could not find any entities matching "${query}" in the knowledge graph.`;
                }

                // Get the best match and show alternatives
                const bestMatch = searchResults[0];
                const entity = await convex.query(api.knowledgeGraph.getEntityByName, { name: bestMatch.name });

                if (!entity) {
                    // Return search results summary
                    let response = `Found similar entities for "${query}":\n`;
                    for (const result of searchResults) {
                        response += `- **${result.name}** (${result.type}): ${result.description || 'No description'}\n`;
                    }
                    return response;
                }

                // Get neighbors for best match
                const neighbors = await convex.query(api.knowledgeGraph.getEntityNeighbors, { entityId: entity._id });

                if (neighbors.length === 0) {
                    return `Found "**${entity.name}**" (${entity.type}) - closest match for "${query}".\n${entity.description || ''}\n\nNo recorded connections yet.`;
                }

                // Group by relationship type
                const grouped = neighbors
                    .filter((n): n is typeof n & { entity: NonNullable<typeof n.entity> } => n.entity !== null)
                    .reduce<Record<string, string[]>>((acc, curr) => {
                        const type = curr.relationship.type;
                        if (!acc[type]) acc[type] = [];
                        acc[type].push(curr.entity.name);
                        return acc;
                    }, {});

                let response = `Found "**${entity.name}**" (${entity.type}) - closest match for "${query}":\n${entity.description || ''}\n\n**Connections:**\n`;

                for (const [relType, names] of Object.entries(grouped) as [string, string[]][]) {
                    response += `- **${relType.replace('_', ' ')}**: ${names.join(', ')}\n`;
                }

                // Show other matches
                if (searchResults.length > 1) {
                    response += `\n**Other related entities:** ${searchResults.slice(1).map(r => r.name).join(', ')}`;
                }

                return response;
            }

            // Get neighbors for exact match
            const neighbors = await convex.query(api.knowledgeGraph.getEntityNeighbors, { entityId: entity._id });

            if (neighbors.length === 0) {
                return `Found "${entity.name}" (${entity.type}) but it has no recorded connections yet.`;
            }

            // Group by relationship type (filter out null entities first)
            const grouped = neighbors
                .filter((n): n is typeof n & { entity: NonNullable<typeof n.entity> } => n.entity !== null)
                .reduce<Record<string, string[]>>((acc, curr) => {
                    const type = curr.relationship.type;
                    if (!acc[type]) acc[type] = [];
                    acc[type].push(curr.entity.name);
                    return acc;
                }, {});

            let response = `Found entry for "**${entity.name}**" (${entity.type}):\n${entity.description || ''}\n\n**Connections:**\n`;

            for (const [relType, names] of Object.entries(grouped) as [string, string[]][]) {
                response += `- **${relType.replace('_', ' ')}**: ${names.join(', ')}\n`;
            }

            return response;
        },
    }),

    // 2. Get detailed info
    get_entity_info: tool({
        description: "Get detailed information about a specific entity from the knowledge graph",
        inputSchema: z.object({
            name: z.string().describe("The name of the entity"),
        }),
        execute: async ({ name }) => {
            const entity = await convex.query(api.knowledgeGraph.getEntityByName, { name });

            if (!entity) {
                return `Entity "${name}" not found.`;
            }

            return {
                name: entity.name,
                type: entity.type,
                description: entity.description,
                aliases: entity.metadata?.aliases?.join(', '),
                sourceDocuments: entity.sourceDocumentIds.length,
            };
        },
    }),
};

export const KG_TOOLS_PROMPT = `
## Knowledge Graph Usage
You have access to a **Knowledge Graph** that stores interconnected information about people, organizations, concepts, and skills extracted from the documents.

### Tools:
- \`explore_knowledge_graph\`: Use this to find what links to a specific topic. querying "Freelancing" might show "Related to: Client Acquisition, Pricing Strategies".
- \`get_entity_info\`: Use this to get specific details about a person or concept.

**When to use:**
- "Who is connected to [Name]?"
- "What concepts are related to [Topic]?"
- "Tell me about the relationship between [Entity A] and [Entity B]"
- "What skills are mentioned in the context of [Job]?"

**Search Strategy:**
If a user asks about relationships or broad concepts, START with \`explore_knowledge_graph\`. If they ask for retrieving specific facts, use RAG context or \`get_entity_info\`.
`;
