import Firecrawl from '@mendable/firecrawl-js';
import { generateEmbedding, chunkText } from '../src/lib/embeddings';
import { storeDocument } from '../src/lib/convex';
import * as dotenv from 'dotenv';
import { api } from '../convex/_generated/api';
import { ConvexHttpClient } from "convex/browser";

// Load environment variables
dotenv.config({ path: '.env.local' });

const FIRECRAWL_API_KEY = process.env.FIRECRAWL_API_KEY;
const WORKFORCE_SESSION_COOKIE = process.env.WORKFORCE_SESSION_COOKIE;
const CONVEX_URL = process.env.NEXT_PUBLIC_CONVEX_URL;

if (!FIRECRAWL_API_KEY) {
    console.error('❌ FIRECRAWL_API_KEY is required');
    process.exit(1);
}

if (!CONVEX_URL) {
    console.error('❌ NEXT_PUBLIC_CONVEX_URL is required');
    process.exit(1);
}

// Initialize clients (using Firecrawl v2 SDK)
const firecrawl = new Firecrawl({ apiKey: FIRECRAWL_API_KEY });
const convex = new ConvexHttpClient(CONVEX_URL);

interface ScrapeResult {
    markdown?: string;
    metadata?: {
        title?: string;
        sourceURL?: string;
        description?: string;
    };
}

interface MapLink {
    url: string;
    title?: string;
}

// Rate limiting configuration
const RATE_LIMIT_DELAY_MS = 6500; // 6.5 seconds between requests (stays under 10/min)
const MAX_RETRIES = 3;
const BASE_RETRY_DELAY_MS = 5000; // Start with 5s, then exponential backoff

/**
 * Sleep for the specified number of milliseconds
 */
function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Extract wait time from rate limit error message
 * e.g., "...please retry after 25s, resets at..."
 */
function extractWaitTime(errorMessage: string): number {
    const match = errorMessage.match(/retry after (\d+)s/);
    if (match) {
        return parseInt(match[1]) * 1000 + 1000; // Add 1s buffer
    }
    return BASE_RETRY_DELAY_MS;
}

/**
 * Check if error is a rate limit error
 */
function isRateLimitError(error: unknown): boolean {
    if (error instanceof Error) {
        return error.message.includes('Rate limit exceeded') ||
            error.message.includes('rate limit') ||
            error.message.includes('429');
    }
    return false;
}

/**
 * Scrape URL with automatic retry on rate limit errors
 */
async function scrapeWithRetry(
    firecrawl: Firecrawl,
    url: string,
    options: object,
    maxRetries: number = MAX_RETRIES
): Promise<ScrapeResult | null> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            return await firecrawl.scrape(url, options) as ScrapeResult;
        } catch (error) {
            lastError = error;

            if (isRateLimitError(error)) {
                const waitTime = extractWaitTime(String(error));
                const backoffTime = Math.min(waitTime, BASE_RETRY_DELAY_MS * Math.pow(2, attempt - 1));

                if (attempt < maxRetries) {
                    console.log(`   ⏳ Rate limited. Waiting ${Math.ceil(backoffTime / 1000)}s before retry ${attempt + 1}/${maxRetries}...`);
                    await sleep(backoffTime);
                } else {
                    console.log(`   ❌ Rate limit exceeded after ${maxRetries} retries`);
                }
            } else {
                // Non-rate-limit error, don't retry
                throw error;
            }
        }
    }

    throw lastError;
}

async function scrapeWorkforce3p0() {
    // Parse command line arguments
    const args = process.argv.slice(2);
    const fullMode = args.includes('--full') || args.includes('full');
    const limitArg = args.find(a => a.startsWith('--limit=') || a.startsWith('limit='));
    // Support: --limit=200, limit=200, or LIMIT env variable
    const limit = limitArg
        ? parseInt(limitArg.split('=')[1])
        : (process.env.LIMIT ? parseInt(process.env.LIMIT) : 100);

    console.log('🚀 Starting Workforce 3.0 scraping (Map-Then-Scrape Mode)...');
    console.log(`   Mode: ${fullMode ? 'FULL (re-scrape everything)' : 'INCREMENTAL (skip existing)'}`);
    console.log(`   Limit: ${limit} pages\n`);

    // Step 1: Get existing URLs from database
    let existingUrls: Set<string> = new Set();
    if (!fullMode) {
        console.log('📊 Step 1: Fetching existing URLs from database...');
        try {
            const urls = await convex.action(api.documents.getAllUrls, {});
            existingUrls = new Set(urls);
            console.log(`   ✅ Found ${existingUrls.size} existing URLs\n`);
        } catch (error) {
            console.error('❌ Failed to fetch existing URLs:', error);
            console.log('   Proceeding without incremental check...\n');
        }
    }

    const headers: Record<string, string> = {};

    if (WORKFORCE_SESSION_COOKIE) {
        headers['Cookie'] = WORKFORCE_SESSION_COOKIE;
        console.log('🔐 Using authenticated session cookie\n');
    }

    try {
        // Step 2: First scrape the homepage with no cache to get fresh links
        console.log('🏠 Step 2a: Scraping homepage fresh (no cache)...');

        const homepageScrape = await scrapeWithRetry(firecrawl, 'https://workforce3p0.com', {
            formats: ['links', 'markdown'],
            maxAge: 0, // FORCE FRESH - bypass all caching
            onlyMainContent: false, // We need the nav/footer links too
            headers: Object.keys(headers).length > 0 ? headers : undefined,
        });

        // Extract links from homepage
        const homepageLinks: string[] = (homepageScrape as { links?: string[] })?.links || [];
        console.log(`   ✅ Found ${homepageLinks.length} links on homepage\n`);

        // Step 2b: Also use map to get more URLs
        console.log('🗺️  Step 2b: Mapping site for additional URLs...');

        const mapResult = await firecrawl.map('https://workforce3p0.com', {
            limit: limit * 2,
            includeSubdomains: false,
        });

        // Extract URLs from map result
        const mapLinks: string[] = (mapResult.links || []).map((link: string | MapLink) =>
            typeof link === 'string' ? link : link.url
        );
        console.log(`   ✅ Map discovered ${mapLinks.length} URLs\n`);

        // Combine both sources, deduplicate
        const allLinks: string[] = [...new Set([...homepageLinks, ...mapLinks])]
            .filter(url => url.startsWith('https://workforce3p0.com'));

        if (allLinks.length === 0) {
            console.error('❌ Map failed: No URLs discovered');
            return;
        }

        console.log(`   ✅ Discovered ${allLinks.length} URLs on the website\n`);

        // Step 3: Filter URLs
        console.log('🔍 Step 3: Filtering URLs...');

        const filteredUrls = allLinks.filter(url => {
            // Skip login, subscribe, and archive pages
            if (url.includes('/login') || url.includes('/subscribe') || url.includes('/archive')) {
                return false;
            }
            // Skip if already exists in database (incremental mode)
            if (existingUrls.has(url)) {
                return false;
            }
            return true;
        });

        const skippedExisting = allLinks.filter(url => existingUrls.has(url)).length;
        const skippedFiltered = allLinks.length - filteredUrls.length - skippedExisting;

        console.log(`   • URLs discovered: ${allLinks.length}`);
        console.log(`   • Skipped (already indexed): ${skippedExisting}`);
        console.log(`   • Skipped (login/subscribe/archive): ${skippedFiltered}`);
        console.log(`   • New URLs to scrape: ${filteredUrls.length}\n`);

        // Apply limit to new URLs
        const urlsToScrape = filteredUrls.slice(0, limit);

        if (urlsToScrape.length === 0) {
            console.log('✨ No new pages to scrape. Database is up to date!');
            return;
        }

        console.log(`📡 Step 4: Scraping ${urlsToScrape.length} new pages...\n`);

        let totalChunks = 0;
        let successfulStores = 0;
        let failedScrapes = 0;

        // Step 4: Scrape each new URL individually
        for (let pageIndex = 0; pageIndex < urlsToScrape.length; pageIndex++) {
            const url = urlsToScrape[pageIndex];
            console.log(`[${pageIndex + 1}/${urlsToScrape.length}] Scraping: ${url}`);

            try {
                const scrapeResult = await scrapeWithRetry(firecrawl, url, {
                    formats: ['markdown'],
                    onlyMainContent: true,
                    headers: Object.keys(headers).length > 0 ? headers : undefined,
                    timeout: 30000,
                });

                if (!scrapeResult || !scrapeResult.markdown) {
                    console.log(`   ⚠️ No content extracted, skipping`);
                    failedScrapes++;
                    continue;
                }

                const title = scrapeResult.metadata?.title || 'Untitled';
                console.log(`   📄 ${title}`);

                // Chunk the content
                const chunks = chunkText(scrapeResult.markdown, 1000, 200);
                console.log(`   📝 Split into ${chunks.length} chunks`);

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

                        // Store in Convex
                        const result = await storeDocument(doc);

                        if (result.success) {
                            successfulStores++;
                            process.stdout.write(`   ✓ Chunk ${i + 1}/${chunks.length} stored\r`);
                        } else {
                            console.error(`   ❌ Failed to store chunk ${i + 1}: ${result.error}`);
                        }

                        totalChunks++;
                        await sleep(300); // Slightly faster since we're doing individual requests
                    } catch (error) {
                        console.error(`   ❌ Error processing chunk ${i + 1}:`, error);
                    }
                }
                console.log('');

                // Rate limit: wait between page scrapes to stay under 10/min
                await sleep(RATE_LIMIT_DELAY_MS);

            } catch (error) {
                console.error(`   ❌ Failed to scrape: ${error}`);
                failedScrapes++;
            }
        }

        console.log('\n' + '='.repeat(50));
        console.log('📊 Scraping Summary:');
        console.log(`   • URLs discovered (map): ${allLinks.length}`);
        console.log(`   • Already indexed (skipped): ${skippedExisting}`);
        console.log(`   • New URLs scraped: ${urlsToScrape.length - failedScrapes}`);
        console.log(`   • Failed scrapes: ${failedScrapes}`);
        console.log(`   • Total chunks created: ${totalChunks}`);
        console.log(`   • Successfully stored: ${successfulStores}`);
        console.log('='.repeat(50));

    } catch (error) {
        console.error('❌ Scraping error:', error);
    }
}



scrapeWorkforce3p0();
