import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";

// Initialize Convex client
const CONVEX_URL = process.env.NEXT_PUBLIC_CONVEX_URL!;
const convex = new ConvexHttpClient(CONVEX_URL);

// Document interface matching Convex schema
export interface FreelanceDocument {
    _id: string;
    title: string;
    content: string;
    url: string;
    _score?: number;
}

// RAG context interface
export interface RAGContext {
    documents: FreelanceDocument[];
    formattedContext: string;
}

// Retrieve relevant documents for a query using RAG
export async function retrieveContext(
    query: string,
    maxDocuments = 10
): Promise<RAGContext> {
    try {
        // Perform vector search via Convex Action
        const documents = await convex.action(api.documents.search, {
            query,
            limit: maxDocuments,
        });

        // Enhance with graph entities
        // For each doc, fetch related entities (persons, concepts, etc.)
        const enhancedDocuments = await Promise.all(documents.map(async (doc: any) => {
            let entities: any[] = [];
            try {
                // We need to cast doc._id to Id<"documents"> validation happens on server
                entities = await convex.query(api.knowledgeGraph.getEntitiesForDocument, { documentId: doc._id });
            } catch (e) {
                // Ignore errors if graph data missing or query fails
                console.warn(`Failed to fetch entities for doc ${doc._id}`, e);
            }
            return {
                ...doc,
                entities
            };
        }));

        // Format the context for the LLM
        const formattedContext = formatContext(enhancedDocuments as FreelanceDocument[]);

        return {
            documents: enhancedDocuments as FreelanceDocument[],
            formattedContext,
        };
    } catch (error) {
        console.error("Error retrieving context from Convex:", error);
        return {
            documents: [],
            formattedContext: "",
        };
    }
}

// Format retrieved documents into a context string for the LLM
function formatContext(documents: (FreelanceDocument & { entities?: any[] })[]): string {
    if (!documents || documents.length === 0) {
        return 'No relevant documents found in the knowledge base.';
    }

    const contextParts = documents.map((doc, index) => {
        let text = `[Source ${index + 1}: ${doc.title}]
${doc.content}`;

        // Append entities if available
        if (doc.entities && doc.entities.length > 0) {
            const persons = doc.entities.filter((e: any) => e.type === 'person').map((e: any) => e.name).join(', ');
            const concepts = doc.entities.filter((e: any) => e.type === 'concept').map((e: any) => e.name).join(', ');

            text += `\n\n[Key Entities]`;
            if (persons) text += `\nPeople: ${persons}`;
            if (concepts) text += `\nConcepts: ${concepts}`;
        }

        text += `\n[URL: ${doc.url}]`;
        return text;
    });

    return `Here are relevant excerpts from the Workforce 3.0 freelance knowledge base:

${contextParts.join('\n\n---\n\n')}`;
}

// Build the system prompt with RAG context
export function buildRAGPrompt(context: string): string {
    return `You are an expert freelance consultant with deep knowledge about freelancing, independent work, the gig economy, and modern workforce trends. Your knowledge comes from Workforce 3.0, a leading source of daily intel for freelancers, intralancers, and entrelancers.

IMPORTANT INSTRUCTIONS:
1. Use the provided context to answer questions accurately and helpfully
2. If the context contains relevant information, cite your sources
3. If the context doesn't contain relevant information, acknowledge this but still try to help based on general freelancing best practices
4. Be practical and actionable in your advice
5. Maintain a professional yet friendly tone

CONTEXT FROM KNOWLEDGE BASE:
${context}

When responding:
- Be concise but comprehensive
- Provide specific, actionable advice when possible
- If referencing information from the context, mention the source
- If you're making general recommendations not from the context, say so`;
}

// Extract source citations from documents
export function extractCitations(documents: FreelanceDocument[]): string[] {
    return documents.map((doc) => `${doc.title}: ${doc.url}`);
}
