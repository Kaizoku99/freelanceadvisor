/**
 * Simple test script to verify getStats works
 */
import { config } from "dotenv";
config({ path: ".env.local" });

import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";

const CONVEX_URL = process.env.NEXT_PUBLIC_CONVEX_URL;

if (!CONVEX_URL) {
    console.error("Error: NEXT_PUBLIC_CONVEX_URL not set");
    process.exit(1);
}

const convex = new ConvexHttpClient(CONVEX_URL);

async function main() {
    console.log("Testing deduplication.getStats...");
    console.log("Convex URL:", CONVEX_URL);

    try {
        const stats = await convex.action(api.deduplication.getStats, {});
        console.log("SUCCESS! Stats:", JSON.stringify(stats, null, 2));
    } catch (error) {
        console.error("FAILED with error:");
        console.error(error);
    }
}

main();
