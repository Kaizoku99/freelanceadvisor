"use client";

import { useState } from "react";
import { usePaginatedQuery, useAction } from "convex/react";
import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import {
    Loader2,
    FileText,
    Network,
    Play,
    CheckCircle2,
    AlertCircle
} from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";

export function KnowledgeGraphDashboard() {
    const { results: documents, status, loadMore } = usePaginatedQuery(
        api.documents.list,
        {},
        { initialNumItems: 50 }
    );
    const extractEntities = useAction(api.entityExtraction.extractEntities);

    // Track extraction state per document
    const [extractingIds, setExtractingIds] = useState<Set<string>>(new Set());

    const handleExtract = async (documentId: Id<"documents">) => {
        try {
            setExtractingIds(prev => new Set(prev).add(documentId));

            await extractEntities({ documentId });

            // Success feedback could be handled via toast here (if available)
            console.log("Extraction complete for", documentId);
        } catch (error) {
            console.error("Extraction failed:", error);
        } finally {
            setExtractingIds(prev => {
                const next = new Set(prev);
                next.delete(documentId);
                return next;
            });
        }
    };

    return (
        <div className="flex flex-col h-full bg-background">
            <div className="flex items-center justify-between p-6 border-b">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight">Knowledge Graph</h1>
                    <p className="text-muted-foreground mt-1">
                        Extract entities and manage relationships from your documents.
                    </p>
                </div>
                <div className="flex gap-2">
                    <Button variant="outline" size="sm">
                        <Network className="mr-2 size-4" />
                        Graph Explorer
                    </Button>
                </div>
            </div>

            <div className="flex-1 overflow-hidden p-6">
                <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 h-full">
                    {/* Document List */}
                    <div className="col-span-2 flex flex-col h-full rounded-xl border bg-card/50 shadow-sm">
                        <div className="p-4 border-b bg-card rounded-t-xl">
                            <h2 className="font-semibold flex items-center gap-2">
                                <FileText className="size-4 text-muted-foreground" />
                                Documents
                                <span className="ml-auto text-xs font-normal text-muted-foreground bg-secondary px-2 py-0.5 rounded-full">
                                    {documents?.length ?? 0}
                                </span>
                            </h2>
                        </div>

                        <ScrollArea className="flex-1 p-4">
                            {status === "LoadingFirstPage" ? (
                                <div className="space-y-3">
                                    {[1, 2, 3].map(i => (
                                        <div key={i} className="h-16 w-full rounded-lg bg-secondary/50 animate-pulse" />
                                    ))}
                                </div>
                            ) : documents.length === 0 ? (
                                <div className="flex flex-col items-center justify-center h-40 text-muted-foreground text-sm border-2 border-dashed rounded-lg">
                                    No documents found. Import some first.
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {documents.map((doc) => (
                                        <div
                                            key={doc._id}
                                            className="flex items-center justify-between p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors group"
                                        >
                                            <div className="flex items-start gap-3 min-w-0">
                                                <div className="p-2 rounded-md bg-indigo-500/10 text-indigo-500">
                                                    <FileText className="size-4" />
                                                </div>
                                                <div className="grid gap-0.5">
                                                    <h3 className="font-medium truncate text-sm">
                                                        {doc.title}
                                                    </h3>
                                                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                                        <span className="truncate max-w-[200px]" title={doc.url}>
                                                            {doc.url}
                                                        </span>
                                                        {doc.hasEntities && (
                                                            <span className="flex items-center gap-1 text-green-600 dark:text-green-500 bg-green-500/10 px-1.5 py-0.5 rounded text-[10px] font-medium">
                                                                <CheckCircle2 className="size-3" />
                                                                Extracted
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-2">
                                                <Button
                                                    size="sm"
                                                    variant={doc.hasEntities ? "outline" : "default"}
                                                    className="h-8"
                                                    onClick={() => handleExtract(doc._id)}
                                                    disabled={extractingIds.has(doc._id)}
                                                >
                                                    {extractingIds.has(doc._id) ? (
                                                        <>
                                                            <Loader2 className="mr-2 size-3 animate-spin" />
                                                            Processing
                                                        </>
                                                    ) : doc.hasEntities ? (
                                                        <>
                                                            <Play className="mr-2 size-3" />
                                                            Re-Extract
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Play className="mr-2 size-3" />
                                                            Extract
                                                        </>
                                                    )}
                                                </Button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </ScrollArea>
                    </div>

                    {/* Quick Stats / Info (Placeholder for Visualization later) */}
                    <div className="flex flex-col gap-6">
                        <div className="p-4 rounded-xl border bg-card/50 shadow-sm">
                            <h3 className="font-medium mb-2 flex items-center gap-2">
                                <Network className="size-4 text-indigo-500" />
                                Graph Status
                            </h3>
                            <div className="text-sm text-muted-foreground space-y-4">
                                <p>
                                    Knowledge graph entity extraction is powered by
                                    <span className="font-medium text-foreground mx-1">Google Gemini</span>.
                                </p>
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="p-3 bg-secondary/50 rounded-lg">
                                        <div className="text-2xl font-bold text-foreground">
                                            {documents?.filter(d => d.hasEntities).length ?? 0}
                                        </div>
                                        <div className="text-xs">Processed Docs</div>
                                    </div>
                                    <div className="p-3 bg-secondary/50 rounded-lg">
                                        <div className="text-2xl font-bold text-foreground">
                                            {/* We could add a query for total entity count later */}
                                            --
                                        </div>
                                        <div className="text-xs">Total Entities</div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="p-4 rounded-xl border bg-blue-500/5 shadow-sm">
                            <h3 className="font-medium mb-2 flex items-center gap-2 text-blue-600 dark:text-blue-400">
                                <AlertCircle className="size-4" />
                                Pro Tip
                            </h3>
                            <p className="text-xs text-muted-foreground">
                                Once extracted, you can ask the chat assistant questions like:
                                <br /><br />
                                <span className="italic">"Who is connected to [Client Name]?"</span>
                                <br />
                                <span className="italic">"Show me relationships for [Topic]"</span>
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
