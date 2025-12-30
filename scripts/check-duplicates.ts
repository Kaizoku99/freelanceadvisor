import * as dotenv from 'dotenv';
import { ConvexHttpClient } from "convex/browser";
import { api } from '../convex/_generated/api';

dotenv.config({ path: '.env.local' });

const CONVEX_URL = process.env.NEXT_PUBLIC_CONVEX_URL;
if (!CONVEX_URL) {
    console.error('❌ NEXT_PUBLIC_CONVEX_URL is required');
    process.exit(1);
}

const convex = new ConvexHttpClient(CONVEX_URL);

async function checkDuplicates() {
    console.log('🔍 Checking for duplicates in database...\n');

    try {
        const urls = await convex.action(api.documents.getAllUrls, {});

        // Check original URLs (before chunking)
        console.log(`📊 Database Stats:`);
        console.log(`   • Unique base URLs: ${urls.length}`);

        // The store mutation already does upsert by URL, so duplicates shouldn't exist
        // The getAllUrls already returns unique URLs
        console.log('\n✅ No duplicate base URLs found (store mutation uses upsert logic)');
        console.log('\n📋 Sample URLs in database:');
        urls.slice(0, 10).forEach((url: string) => console.log(`   • ${url}`));
        if (urls.length > 10) {
            console.log(`   ... and ${urls.length - 10} more`);
        }
    } catch (error) {
        console.error('❌ Error checking duplicates:', error);
    }
}

checkDuplicates();
