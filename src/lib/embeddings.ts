import { embed, embedMany } from 'ai';
import { google } from '@ai-sdk/google';

// Use Google's text-embedding-004 model directly (768 dimensions by default)
const embeddingModel = google.textEmbeddingModel('text-embedding-004');

// Generate embeddings for text using Google AI (768 dimensions)
export async function generateEmbedding(text: string): Promise<number[]> {
    const { embedding } = await embed({
        model: embeddingModel,
        value: text,
    });

    return embedding;
}

// Generate embeddings for multiple texts in a batch
export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
    const { embeddings } = await embedMany({
        model: embeddingModel,
        values: texts,
    });

    return embeddings;
}

// Chunk text into smaller pieces for better embedding quality
export function chunkText(
    text: string,
    maxChunkSize = 1000,
    overlapSize = 200
): string[] {
    const chunks: string[] = [];

    // Split by paragraphs first
    const paragraphs = text.split(/\n\n+/);
    let currentChunk = '';

    for (const paragraph of paragraphs) {
        // If adding this paragraph would exceed max size
        if (currentChunk.length + paragraph.length > maxChunkSize && currentChunk.length > 0) {
            chunks.push(currentChunk.trim());
            // Start new chunk with overlap from previous
            const words = currentChunk.split(' ');
            const overlapWords = words.slice(-Math.floor(overlapSize / 5));
            currentChunk = overlapWords.join(' ') + '\n\n' + paragraph;
        } else {
            currentChunk += (currentChunk ? '\n\n' : '') + paragraph;
        }
    }

    // Add the last chunk
    if (currentChunk.trim()) {
        chunks.push(currentChunk.trim());
    }

    return chunks;
}

