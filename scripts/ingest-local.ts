import { generateEmbedding, chunkText } from '../src/lib/embeddings';
import { storeDocument } from '../src/lib/convex';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import { api } from '../convex/_generated/api';
import { ConvexHttpClient } from "convex/browser";

// Load environment variables
dotenv.config({ path: '.env.local' });

const CONVEX_URL = process.env.NEXT_PUBLIC_CONVEX_URL;
if (!CONVEX_URL) {
    console.error('❌ NEXT_PUBLIC_CONVEX_URL is required');
    process.exit(1);
}

const convex = new ConvexHttpClient(CONVEX_URL);

interface FirecrawlPage {
    markdown?: string;
    metadata?: {
        title?: string;
        sourceURL?: string;
        [key: string]: any;
    };
}

async function ingestLocalData() {
    // Parse command line arguments AND environment variables
    // npm consumes --flag arguments, so we support both styles
    const args = process.argv.slice(2);
    const appendMode = args.includes('--append') || args.includes('append') || process.env.APPEND === '1';

    // Support: --dir folder, dir=folder, or DIR env variable
    const dirArgIndex = args.findIndex(a => a === '--dir' || a === 'dir');
    const dirEqualsArg = args.find(a => a.startsWith('dir='));
    const customDir = dirEqualsArg
        ? dirEqualsArg.split('=')[1]
        : (dirArgIndex !== -1 && args[dirArgIndex + 1]
            ? args[dirArgIndex + 1]
            : (process.env.DIR || 'crawled free'));

    console.log('🚀 Starting local data ingestion...');
    console.log(`   Mode: ${appendMode ? 'APPEND (preserving existing data)' : 'REPLACE (clearing first)'}`);
    console.log(`   Directory: ${customDir}\n`);

    const dataDir = path.join(process.cwd(), customDir);

    if (!fs.existsSync(dataDir)) {
        console.error(`❌ Directory not found: ${dataDir}`);
        process.exit(1);
    }

    // Only clear if NOT in append mode
    if (!appendMode) {
        console.log('🧹 Clearing existing documents...');
        try {
            await convex.mutation(api.documents.clearAll, {});
            console.log('✅ Database cleared\n');
        } catch (error) {
            console.error('❌ Failed to clear database:', error);
            process.exit(1);
        }
    } else {
        console.log('📎 Append mode: Skipping database clear (existing docs preserved)\n');
    }

    // 2. Read files
    const files = fs.readdirSync(dataDir).filter(f => f.endsWith('.json'));
    console.log(`📂 Found ${files.length} JSON files`);

    let totalChunks = 0;
    let successfulStores = 0;
    let processedFiles = 0;

    for (const file of files) {
        const filePath = path.join(dataDir, file);
        try {
            const content = fs.readFileSync(filePath, 'utf-8');
            const page: FirecrawlPage = JSON.parse(content);

            if (!page.markdown || !page.metadata?.sourceURL) {
                console.warn(`⚠️ Skipping ${file}: Missing markdown or URL`);
                continue;
            }

            const url = page.metadata.sourceURL;
            const title = page.metadata.title || 'Untitled';

            // Filter out unrelated pages if needed (login, etc)
            if (url.includes('/login') || url.includes('/subscribe') || url.includes('/archive')) {
                continue;
            }

            console.log(`📄 Processing (${processedFiles + 1}/${files.length}): ${title}`);

            const chunks = chunkText(page.markdown, 1000, 200);

            for (let i = 0; i < chunks.length; i++) {
                const chunk = chunks[i];

                try {
                    const embedding = await generateEmbedding(chunk);

                    const doc = {
                        title: chunks.length > 1 ? `${title} (Part ${i + 1}/${chunks.length})` : title,
                        content: chunk,
                        url: chunks.length > 1 ? `${url}#chunk-${i + 1}` : url,
                        embedding,
                        metadata: {
                            author: 'Workforce 3.0',
                            chunk_index: i,
                            total_chunks: chunks.length,
                        },
                    };

                    const result = await storeDocument(doc);

                    if (result.success) {
                        successfulStores++;
                    } else {
                        console.error(`   ❌ Failed to store chunk ${i + 1}: ${result.error}`);
                    }
                    totalChunks++;

                    // Small delay to be nice to the embedding API
                    await new Promise(r => setTimeout(r, 100));

                } catch (err) {
                    console.error(`   ❌ Error processing chunk ${i + 1}:`, err);
                }
            }
            processedFiles++;
        } catch (err) {
            console.error(`❌ Error reading file ${file}:`, err);
        }
    }

    console.log('\n' + '='.repeat(50));
    console.log('📊 Ingestion Summary:');
    console.log(`   • Files processed: ${processedFiles}`);
    console.log(`   • Total chunks: ${totalChunks}`);
    console.log(`   • Successfully stored: ${successfulStores}`);
    console.log('='.repeat(50));
}

ingestLocalData();
