import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";
import * as dotenv from 'dotenv';

// Load environment variables
dotenv.config({ path: '.env.local' });

const CONVEX_URL = process.env.NEXT_PUBLIC_CONVEX_URL;

if (!CONVEX_URL) {
    console.error('❌ NEXT_PUBLIC_CONVEX_URL is required');
    process.exit(1);
}

// Initialize Convex client
const convex = new ConvexHttpClient(CONVEX_URL);

// Function to store a document
export async function storeDocument(doc: any): Promise<{ success: boolean; error?: string }> {
    try {
        await convex.mutation(api.documents.store, {
            title: doc.title,
            content: doc.content,
            url: doc.url,
            embedding: doc.embedding,
            metadata: doc.metadata,
        });
        return { success: true };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}
