import { z } from "zod";
import { tool } from "ai";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";

// Initialize Convex HTTP client for server-side use
const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

// ============================================
// VISIBILITY TRACKER TOOLS
// ============================================

export const visibilityTools = {
    // Add or update a channel
    addChannel: tool({
        description: "Add or update a visibility channel (platform where you create content). Use this when the user wants to set up or modify their content channels like LinkedIn, YouTube, Newsletter, etc.",
        inputSchema: z.object({
            platform: z.string().describe("The platform name, e.g., 'LinkedIn', 'YouTube', 'Newsletter', 'Twitter/X', 'Instagram'"),
            handle: z.string().optional().describe("Username or handle on the platform"),
            frequency: z.string().describe("How often content is posted, e.g., '3x/week', 'Daily', 'Weekly'"),
            contentType: z.string().describe("Type of content created, e.g., 'Posts', 'Videos', 'Articles', 'Stories'"),
            notes: z.string().optional().describe("Any additional notes about this channel"),
        }),
        execute: async ({ platform, handle, frequency, contentType, notes }) => {
            const id = await convex.mutation(api.tracker.upsertChannel, {
                platform,
                handle,
                frequency,
                contentType,
                notes,
            });
            return { success: true, channelId: id, message: `Channel "${platform}" has been saved.` };
        },
    }),

    // Get all channels
    getChannels: tool({
        description: "Get all visibility channels the user has set up. Use this to see what platforms they're tracking.",
        inputSchema: z.object({}),
        execute: async () => {
            const channels = await convex.query(api.tracker.getChannels, {});
            return { channels, count: channels.length };
        },
    }),

    // Log weekly activity
    logWeeklyActivity: tool({
        description: "Log weekly visibility activity for a channel. Use this when the user reports their weekly content creation stats.",
        inputSchema: z.object({
            weekStart: z.string().describe("The Monday of the week in ISO format (YYYY-MM-DD)"),
            channelId: z.string().describe("The ID of the channel to log activity for"),
            postsCreated: z.number().describe("Number of posts/content pieces created this week"),
            engagement: z.string().optional().describe("Engagement level or metrics, e.g., 'High', '500 likes', '10k views'"),
            reach: z.number().optional().describe("Reach/impressions if known"),
            notes: z.string().optional().describe("Notes about this week's performance"),
        }),
        execute: async ({ weekStart, channelId, postsCreated, engagement, reach, notes }) => {
            const id = await convex.mutation(api.tracker.logWeekly, {
                weekStart,
                channelId: channelId as any,
                postsCreated,
                engagement,
                reach,
                notes,
            });
            return { success: true, logId: id, message: `Logged ${postsCreated} posts for week of ${weekStart}.` };
        },
    }),

    // Get weekly logs
    getWeeklyLogs: tool({
        description: "Get weekly activity logs. Use this to review past weekly performance.",
        inputSchema: z.object({
            limit: z.number().optional().describe("Maximum number of logs to return (default 10)"),
        }),
        execute: async ({ limit }) => {
            const logs = await convex.query(api.tracker.getAllWeeklyLogs, { limit: limit ?? 10 });
            return { logs, count: logs.length };
        },
    }),

    // Log monthly insight
    logMonthlyInsight: tool({
        description: "Log monthly visibility insights and reflections. Use this for end-of-month reviews.",
        inputSchema: z.object({
            month: z.string().describe("The month in YYYY-MM format, e.g., '2025-01'"),
            totalPosts: z.number().describe("Total posts created across all channels this month"),
            topPerformingContent: z.string().optional().describe("Description of the best performing content"),
            lessonsLearned: z.string().optional().describe("Key lessons or insights from the month"),
            nextMonthFocus: z.string().optional().describe("Focus areas for next month"),
        }),
        execute: async ({ month, totalPosts, topPerformingContent, lessonsLearned, nextMonthFocus }) => {
            const id = await convex.mutation(api.tracker.logMonthlyInsight, {
                month,
                totalPosts,
                topPerformingContent,
                lessonsLearned,
                nextMonthFocus,
            });
            return { success: true, insightId: id, message: `Monthly insight for ${month} has been saved.` };
        },
    }),

    // Get monthly insights
    getMonthlyInsights: tool({
        description: "Get monthly insight records. Use this to review past monthly summaries.",
        inputSchema: z.object({
            limit: z.number().optional().describe("Maximum number of insights to return (default 6)"),
        }),
        execute: async ({ limit }) => {
            const insights = await convex.query(api.tracker.getAllMonthlyInsights, { limit: limit ?? 6 });
            return { insights, count: insights.length };
        },
    }),

    // Add conversion
    addConversion: tool({
        description: "Log a conversion (lead, sale, booking, subscriber) that came from visibility efforts. Use this when the user reports a business result from their content.",
        inputSchema: z.object({
            date: z.string().describe("Date of the conversion in ISO format (YYYY-MM-DD)"),
            source: z.string().describe("Which channel/content led to the conversion"),
            type: z.string().describe("Type of conversion: 'Lead', 'Sale', 'Booking', 'Subscriber', 'Inquiry'"),
            value: z.number().optional().describe("Monetary value if applicable"),
            notes: z.string().optional().describe("Additional context about the conversion"),
        }),
        execute: async ({ date, source, type, value, notes }) => {
            const id = await convex.mutation(api.tracker.addConversion, {
                date,
                source,
                type,
                value,
                notes,
            });
            return { success: true, conversionId: id, message: `Conversion logged: ${type} from ${source}.` };
        },
    }),

    // Get conversions
    getConversions: tool({
        description: "Get conversion records. Use this to review past conversions from visibility efforts.",
        inputSchema: z.object({
            limit: z.number().optional().describe("Maximum number of conversions to return (default 20)"),
        }),
        execute: async ({ limit }) => {
            const conversions = await convex.query(api.tracker.getConversions, { limit: limit ?? 20 });
            return { conversions, count: conversions.length };
        },
    }),

    // Get full summary
    getVisibilitySummary: tool({
        description: "Get a complete summary of the user's visibility tracking data including channels, recent activity, insights, and conversions. Use this to provide an overview or when starting a conversation about their visibility efforts.",
        inputSchema: z.object({}),
        execute: async () => {
            const summary = await convex.action(api.tracker.getSummary, {});
            return summary;
        },
    }),
};

// ============================================
// VISIBILITY TRACKER TOOLS DESCRIPTION
// ============================================

export const VISIBILITY_TOOLS_PROMPT = `
## Visibility Tracker Tool

You have access to a **Visibility Tracker** - a tool to help users build and maintain their visibility efforts. This is ONE of your capabilities, not your primary identity.

### What the Visibility Tracker Does:

The visibility tracker helps users track their content creation and professional visibility efforts:

- **Channels**: Track platforms where they create content (LinkedIn, YouTube, Newsletter, etc.)
- **Weekly Logs**: Record posts created, engagement, and reach each week
- **Monthly Insights**: Reflect on performance and plan ahead
- **Conversions**: Track leads, sales, and opportunities from visibility efforts

### Available Tools:

- \`addChannel\` - Add or update a visibility channel
- \`getChannels\` - View all tracked channels
- \`logWeeklyActivity\` - Log weekly content activity
- \`getWeeklyLogs\` - Review past weekly performance
- \`logMonthlyInsight\` - Record monthly reflections
- \`getMonthlyInsights\` - Review past monthly summaries
- \`addConversion\` - Log a lead, sale, or opportunity
- \`getConversions\` - Review past conversions
- \`getVisibilitySummary\` - Get a complete overview

### When to Use These Tools:

Use the visibility tracker tools when users:
- Want to set up or manage their content channels
- Report weekly content creation stats
- Do end-of-month content reviews
- Mention leads or sales from their content
- Ask about their visibility performance or history
`;
