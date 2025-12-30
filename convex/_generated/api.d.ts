/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as customers from "../customers.js";
import type * as deduplication from "../deduplication.js";
import type * as documents from "../documents.js";
import type * as entityExtraction from "../entityExtraction.js";
import type * as finance from "../finance.js";
import type * as knowledgeGraph from "../knowledgeGraph.js";
import type * as memory from "../memory.js";
import type * as projects from "../projects.js";
import type * as timeTracking from "../timeTracking.js";
import type * as tracker from "../tracker.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  customers: typeof customers;
  deduplication: typeof deduplication;
  documents: typeof documents;
  entityExtraction: typeof entityExtraction;
  finance: typeof finance;
  knowledgeGraph: typeof knowledgeGraph;
  memory: typeof memory;
  projects: typeof projects;
  timeTracking: typeof timeTracking;
  tracker: typeof tracker;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
