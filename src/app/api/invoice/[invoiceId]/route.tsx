import { renderToBuffer, Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import React from "react";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../../convex/_generated/api";
import { Id } from "../../../../../convex/_generated/dataModel";


// Initialize Convex client
const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

// Styles
const styles = StyleSheet.create({
    page: {
        padding: 40,
        fontSize: 10,
        fontFamily: "Helvetica",
        backgroundColor: "#ffffff",
    },
    header: {
        flexDirection: "row",
        justifyContent: "space-between",
        marginBottom: 30,
    },
    invoiceTitle: {
        fontSize: 28,
        fontWeight: "bold",
        color: "#1a1a1a",
        marginBottom: 5,
    },
    invoiceNumber: {
        fontSize: 12,
        color: "#666666",
    },
    fromToContainer: {
        flexDirection: "row",
        justifyContent: "space-between",
        marginBottom: 30,
    },
    addressBlock: {
        width: "45%",
    },
    addressTitle: {
        fontSize: 10,
        fontWeight: "bold",
        color: "#666666",
        marginBottom: 8,
        textTransform: "uppercase",
        letterSpacing: 1,
    },
    addressText: {
        fontSize: 10,
        color: "#333333",
        lineHeight: 1.6,
    },
    companyName: {
        fontSize: 12,
        fontWeight: "bold",
        color: "#1a1a1a",
        marginBottom: 4,
    },
    metaContainer: {
        flexDirection: "row",
        justifyContent: "flex-end",
        marginBottom: 30,
    },
    metaBox: {
        backgroundColor: "#f8f9fa",
        padding: 15,
        borderRadius: 4,
        minWidth: 200,
    },
    metaRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        marginBottom: 6,
    },
    metaLabel: {
        fontSize: 9,
        color: "#666666",
        textTransform: "uppercase",
    },
    metaValue: {
        fontSize: 10,
        fontWeight: "bold",
        color: "#1a1a1a",
    },
    table: {
        marginBottom: 30,
    },
    tableHeader: {
        flexDirection: "row",
        backgroundColor: "#1a1a1a",
        padding: 12,
        borderRadius: 4,
    },
    tableHeaderText: {
        color: "#ffffff",
        fontSize: 9,
        fontWeight: "bold",
        textTransform: "uppercase",
        letterSpacing: 0.5,
    },
    tableRow: {
        flexDirection: "row",
        padding: 12,
        borderBottomWidth: 1,
        borderBottomColor: "#eeeeee",
    },
    colDescription: {
        width: "50%",
    },
    colQty: {
        width: "15%",
        textAlign: "center",
    },
    colRate: {
        width: "17.5%",
        textAlign: "right",
    },
    colAmount: {
        width: "17.5%",
        textAlign: "right",
    },
    cellText: {
        fontSize: 10,
        color: "#333333",
    },
    summaryContainer: {
        flexDirection: "row",
        justifyContent: "flex-end",
        marginBottom: 30,
    },
    summaryBox: {
        width: 250,
    },
    summaryRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        padding: 8,
        borderBottomWidth: 1,
        borderBottomColor: "#eeeeee",
    },
    summaryLabel: {
        fontSize: 10,
        color: "#666666",
    },
    summaryValue: {
        fontSize: 10,
        color: "#333333",
    },
    totalRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        padding: 12,
        backgroundColor: "#1a1a1a",
        borderRadius: 4,
        marginTop: 4,
    },
    totalLabel: {
        fontSize: 12,
        fontWeight: "bold",
        color: "#ffffff",
    },
    totalValue: {
        fontSize: 14,
        fontWeight: "bold",
        color: "#ffffff",
    },
    notes: {
        fontSize: 9,
        color: "#666666",
        lineHeight: 1.6,
        marginTop: 10,
        padding: 15,
        backgroundColor: "#fffbeb",
        borderRadius: 4,
        borderLeftWidth: 3,
        borderLeftColor: "#f59e0b",
    },
    statusBadge: {
        position: "absolute",
        top: 40,
        right: 40,
    },
});

// Format currency
const formatCurrency = (amount: number, currency: string = "USD"): string => {
    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: currency,
    }).format(amount);
};

// Format date
const formatDate = (dateStr: string): string => {
    const date = new Date(dateStr);
    return date.toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
    });
};

// Invoice PDF Component
interface InvoiceData {
    invoiceNumber: string;
    issueDate: string;
    dueDate: string;
    status: string;
    customerName: string;
    customerEmail?: string;
    customerCompany?: string;
    customerAddress?: string;
    lineItems: Array<{
        description: string;
        quantity: number;
        rate: number;
        amount: number;
    }>;
    subtotal: number;
    taxRate?: number;
    taxAmount?: number;
    total: number;
    currency: string;
    notes?: string;
    paymentTerms?: string;
}

const InvoicePDF = ({ data }: { data: InvoiceData }) => (
    <Document>
        <Page size="A4" style={styles.page}>
            {/* Header */}
            <View style={styles.header}>
                <View>
                    <Text style={styles.invoiceTitle}>INVOICE</Text>
                    <Text style={styles.invoiceNumber}>{data.invoiceNumber}</Text>
                </View>
            </View>

            {/* From / To */}
            <View style={styles.fromToContainer}>
                <View style={styles.addressBlock}>
                    <Text style={styles.addressTitle}>From</Text>
                    <Text style={styles.companyName}>Your Business Name</Text>
                    <Text style={styles.addressText}>your@email.com</Text>
                </View>

                <View style={styles.addressBlock}>
                    <Text style={styles.addressTitle}>Bill To</Text>
                    <Text style={styles.companyName}>
                        {data.customerCompany || data.customerName}
                    </Text>
                    {data.customerEmail && (
                        <Text style={styles.addressText}>{data.customerEmail}</Text>
                    )}
                    {data.customerAddress && (
                        <Text style={styles.addressText}>{data.customerAddress}</Text>
                    )}
                </View>
            </View>

            {/* Meta Info */}
            <View style={styles.metaContainer}>
                <View style={styles.metaBox}>
                    <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>Issue Date</Text>
                        <Text style={styles.metaValue}>{formatDate(data.issueDate)}</Text>
                    </View>
                    <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>Due Date</Text>
                        <Text style={styles.metaValue}>{formatDate(data.dueDate)}</Text>
                    </View>
                    <View style={[styles.metaRow, { marginBottom: 0 }]}>
                        <Text style={styles.metaLabel}>Terms</Text>
                        <Text style={styles.metaValue}>{data.paymentTerms || "Net 30"}</Text>
                    </View>
                </View>
            </View>

            {/* Line Items */}
            <View style={styles.table}>
                <View style={styles.tableHeader}>
                    <Text style={[styles.tableHeaderText, styles.colDescription]}>Description</Text>
                    <Text style={[styles.tableHeaderText, styles.colQty]}>Qty</Text>
                    <Text style={[styles.tableHeaderText, styles.colRate]}>Rate</Text>
                    <Text style={[styles.tableHeaderText, styles.colAmount]}>Amount</Text>
                </View>

                {data.lineItems.map((item, index) => (
                    <View key={index} style={styles.tableRow}>
                        <Text style={[styles.cellText, styles.colDescription]}>{item.description}</Text>
                        <Text style={[styles.cellText, styles.colQty]}>{item.quantity}</Text>
                        <Text style={[styles.cellText, styles.colRate]}>
                            {formatCurrency(item.rate, data.currency)}
                        </Text>
                        <Text style={[styles.cellText, styles.colAmount]}>
                            {formatCurrency(item.amount, data.currency)}
                        </Text>
                    </View>
                ))}
            </View>

            {/* Summary */}
            <View style={styles.summaryContainer}>
                <View style={styles.summaryBox}>
                    <View style={styles.summaryRow}>
                        <Text style={styles.summaryLabel}>Subtotal</Text>
                        <Text style={styles.summaryValue}>
                            {formatCurrency(data.subtotal, data.currency)}
                        </Text>
                    </View>

                    {data.taxRate !== undefined && data.taxRate > 0 && (
                        <View style={styles.summaryRow}>
                            <Text style={styles.summaryLabel}>Tax ({data.taxRate}%)</Text>
                            <Text style={styles.summaryValue}>
                                {formatCurrency(data.taxAmount || 0, data.currency)}
                            </Text>
                        </View>
                    )}

                    <View style={styles.totalRow}>
                        <Text style={styles.totalLabel}>Total Due</Text>
                        <Text style={styles.totalValue}>
                            {formatCurrency(data.total, data.currency)}
                        </Text>
                    </View>
                </View>
            </View>

            {/* Notes */}
            {data.notes && (
                <View>
                    <Text style={styles.notes}>{data.notes}</Text>
                </View>
            )}
        </Page>
    </Document>
);

export async function GET(
    request: Request,
    { params }: { params: Promise<{ invoiceId: string }> }
) {
    try {
        const { invoiceId } = await params;

        // Fetch invoice data from Convex
        const invoice = await convex.query(api.finance.get, {
            id: invoiceId as Id<"invoices">
        });

        if (!invoice) {
            return new Response("Invoice not found", { status: 404 });
        }

        // Prepare invoice data for PDF
        const invoiceData: InvoiceData = {
            invoiceNumber: invoice.invoiceNumber,
            issueDate: invoice.issueDate,
            dueDate: invoice.dueDate,
            status: invoice.status,
            customerName: invoice.customer?.name || "Unknown",
            customerEmail: invoice.customer?.email,
            customerCompany: invoice.customer?.company,
            customerAddress: invoice.customer?.address,
            lineItems: invoice.lineItems,
            subtotal: invoice.subtotal,
            taxRate: invoice.taxRate,
            taxAmount: invoice.taxAmount,
            total: invoice.total,
            currency: invoice.currency,
            notes: invoice.notes,
            paymentTerms: invoice.paymentTerms,
        };

        // Generate PDF buffer
        const pdfBuffer = await renderToBuffer(<InvoicePDF data={invoiceData} />);

        // Convert Node.js Buffer to Uint8Array for Response compatibility
        const uint8Array = new Uint8Array(pdfBuffer);

        // Return PDF response
        return new Response(uint8Array, {
            headers: {
                "Content-Type": "application/pdf",
                "Content-Disposition": `attachment; filename="${invoice.invoiceNumber}.pdf"`,
            },
        });
    } catch (error) {
        console.error("Error generating invoice PDF:", error);
        return new Response(
            JSON.stringify({ error: "Failed to generate invoice PDF" }),
            { status: 500, headers: { "Content-Type": "application/json" } }
        );
    }
}
