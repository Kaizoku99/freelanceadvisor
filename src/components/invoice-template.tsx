"use client";

import React from "react";
import {
    Document,
    Page,
    Text,
    View,
    StyleSheet,
    Font,
    Image,
} from "@react-pdf/renderer";

// Register fonts (using system fonts to avoid CDN issues)
Font.register({
    family: "Helvetica",
    fonts: [
        { src: "Helvetica" },
        { src: "Helvetica-Bold", fontWeight: "bold" },
    ],
});

// Styles for the invoice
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
    logoSection: {
        flexDirection: "column",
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
    tableRowAlt: {
        backgroundColor: "#fafafa",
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
    footer: {
        marginTop: 20,
    },
    paymentSection: {
        marginBottom: 20,
    },
    sectionTitle: {
        fontSize: 11,
        fontWeight: "bold",
        color: "#1a1a1a",
        marginBottom: 10,
    },
    paymentDetails: {
        backgroundColor: "#f8f9fa",
        padding: 15,
        borderRadius: 4,
    },
    paymentRow: {
        flexDirection: "row",
        marginBottom: 4,
    },
    paymentLabel: {
        fontSize: 9,
        color: "#666666",
        width: 100,
    },
    paymentValue: {
        fontSize: 10,
        color: "#333333",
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
    qrContainer: {
        position: "absolute",
        bottom: 40,
        right: 40,
        alignItems: "center",
    },
    qrCode: {
        width: 60,
        height: 60,
    },
    qrText: {
        fontSize: 8,
        color: "#999999",
        marginTop: 4,
    },
    statusBadge: {
        position: "absolute",
        top: 40,
        right: 40,
        padding: "6 12",
        borderRadius: 4,
        fontSize: 10,
        fontWeight: "bold",
        textTransform: "uppercase",
    },
    statusPaid: {
        backgroundColor: "#dcfce7",
        color: "#166534",
    },
    statusSent: {
        backgroundColor: "#dbeafe",
        color: "#1e40af",
    },
    statusDraft: {
        backgroundColor: "#f3f4f6",
        color: "#374151",
    },
    statusOverdue: {
        backgroundColor: "#fee2e2",
        color: "#991b1b",
    },
});

// Types
interface LineItem {
    description: string;
    quantity: number;
    rate: number;
    amount: number;
}

interface InvoiceData {
    invoiceNumber: string;
    issueDate: string;
    dueDate: string;
    status: "draft" | "sent" | "paid" | "overdue" | "cancelled";

    // From (your business)
    fromName: string;
    fromEmail?: string;
    fromPhone?: string;
    fromAddress?: string;
    fromCity?: string;
    fromCountry?: string;

    // To (customer)
    customerName: string;
    customerEmail?: string;
    customerCompany?: string;
    customerAddress?: string;
    customerCity?: string;
    customerCountry?: string;

    // Line items
    lineItems: LineItem[];

    // Totals
    subtotal: number;
    taxRate?: number;
    taxAmount?: number;
    total: number;
    currency: string;

    // Payment
    paymentTerms?: string;
    bankName?: string;
    accountNumber?: string;
    routingNumber?: string;

    // Notes
    notes?: string;

    // QR Code (base64)
    qrCode?: string;
}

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

// Get status style
const getStatusStyle = (status: string) => {
    switch (status) {
        case "paid":
            return styles.statusPaid;
        case "sent":
            return styles.statusSent;
        case "overdue":
            return styles.statusOverdue;
        default:
            return styles.statusDraft;
    }
};

// Invoice PDF Component
export const InvoiceTemplate: React.FC<{ invoice: InvoiceData }> = ({ invoice }) => {
    return (
        <Document>
            <Page size="A4" style={styles.page}>
                {/* Status Badge */}
                <View style={[styles.statusBadge, getStatusStyle(invoice.status)]}>
                    <Text>{invoice.status.toUpperCase()}</Text>
                </View>

                {/* Header */}
                <View style={styles.header}>
                    <View style={styles.logoSection}>
                        <Text style={styles.invoiceTitle}>INVOICE</Text>
                        <Text style={styles.invoiceNumber}>{invoice.invoiceNumber}</Text>
                    </View>
                </View>

                {/* From / To */}
                <View style={styles.fromToContainer}>
                    <View style={styles.addressBlock}>
                        <Text style={styles.addressTitle}>From</Text>
                        <Text style={styles.companyName}>{invoice.fromName}</Text>
                        {invoice.fromEmail && (
                            <Text style={styles.addressText}>{invoice.fromEmail}</Text>
                        )}
                        {invoice.fromPhone && (
                            <Text style={styles.addressText}>{invoice.fromPhone}</Text>
                        )}
                        {invoice.fromAddress && (
                            <Text style={styles.addressText}>{invoice.fromAddress}</Text>
                        )}
                        {(invoice.fromCity || invoice.fromCountry) && (
                            <Text style={styles.addressText}>
                                {[invoice.fromCity, invoice.fromCountry].filter(Boolean).join(", ")}
                            </Text>
                        )}
                    </View>

                    <View style={styles.addressBlock}>
                        <Text style={styles.addressTitle}>Bill To</Text>
                        <Text style={styles.companyName}>
                            {invoice.customerCompany || invoice.customerName}
                        </Text>
                        {invoice.customerCompany && (
                            <Text style={styles.addressText}>{invoice.customerName}</Text>
                        )}
                        {invoice.customerEmail && (
                            <Text style={styles.addressText}>{invoice.customerEmail}</Text>
                        )}
                        {invoice.customerAddress && (
                            <Text style={styles.addressText}>{invoice.customerAddress}</Text>
                        )}
                        {(invoice.customerCity || invoice.customerCountry) && (
                            <Text style={styles.addressText}>
                                {[invoice.customerCity, invoice.customerCountry].filter(Boolean).join(", ")}
                            </Text>
                        )}
                    </View>
                </View>

                {/* Meta Info */}
                <View style={styles.metaContainer}>
                    <View style={styles.metaBox}>
                        <View style={styles.metaRow}>
                            <Text style={styles.metaLabel}>Issue Date</Text>
                            <Text style={styles.metaValue}>{formatDate(invoice.issueDate)}</Text>
                        </View>
                        <View style={styles.metaRow}>
                            <Text style={styles.metaLabel}>Due Date</Text>
                            <Text style={styles.metaValue}>{formatDate(invoice.dueDate)}</Text>
                        </View>
                        <View style={[styles.metaRow, { marginBottom: 0 }]}>
                            <Text style={styles.metaLabel}>Payment Terms</Text>
                            <Text style={styles.metaValue}>{invoice.paymentTerms || "Net 30"}</Text>
                        </View>
                    </View>
                </View>

                {/* Line Items Table */}
                <View style={styles.table}>
                    <View style={styles.tableHeader}>
                        <Text style={[styles.tableHeaderText, styles.colDescription]}>Description</Text>
                        <Text style={[styles.tableHeaderText, styles.colQty]}>Qty</Text>
                        <Text style={[styles.tableHeaderText, styles.colRate]}>Rate</Text>
                        <Text style={[styles.tableHeaderText, styles.colAmount]}>Amount</Text>
                    </View>

                    {invoice.lineItems.map((item, index) => (
                        <View
                            key={index}
                            style={[styles.tableRow, index % 2 === 1 ? styles.tableRowAlt : {}]}
                        >
                            <Text style={[styles.cellText, styles.colDescription]}>{item.description}</Text>
                            <Text style={[styles.cellText, styles.colQty]}>{item.quantity}</Text>
                            <Text style={[styles.cellText, styles.colRate]}>
                                {formatCurrency(item.rate, invoice.currency)}
                            </Text>
                            <Text style={[styles.cellText, styles.colAmount]}>
                                {formatCurrency(item.amount, invoice.currency)}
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
                                {formatCurrency(invoice.subtotal, invoice.currency)}
                            </Text>
                        </View>

                        {invoice.taxRate !== undefined && invoice.taxRate > 0 && (
                            <View style={styles.summaryRow}>
                                <Text style={styles.summaryLabel}>Tax ({invoice.taxRate}%)</Text>
                                <Text style={styles.summaryValue}>
                                    {formatCurrency(invoice.taxAmount || 0, invoice.currency)}
                                </Text>
                            </View>
                        )}

                        <View style={styles.totalRow}>
                            <Text style={styles.totalLabel}>Total Due</Text>
                            <Text style={styles.totalValue}>
                                {formatCurrency(invoice.total, invoice.currency)}
                            </Text>
                        </View>
                    </View>
                </View>

                {/* Footer */}
                <View style={styles.footer}>
                    {/* Payment Details */}
                    {(invoice.bankName || invoice.accountNumber) && (
                        <View style={styles.paymentSection}>
                            <Text style={styles.sectionTitle}>Payment Details</Text>
                            <View style={styles.paymentDetails}>
                                {invoice.bankName && (
                                    <View style={styles.paymentRow}>
                                        <Text style={styles.paymentLabel}>Bank Name:</Text>
                                        <Text style={styles.paymentValue}>{invoice.bankName}</Text>
                                    </View>
                                )}
                                {invoice.accountNumber && (
                                    <View style={styles.paymentRow}>
                                        <Text style={styles.paymentLabel}>Account #:</Text>
                                        <Text style={styles.paymentValue}>{invoice.accountNumber}</Text>
                                    </View>
                                )}
                                {invoice.routingNumber && (
                                    <View style={styles.paymentRow}>
                                        <Text style={styles.paymentLabel}>Routing #:</Text>
                                        <Text style={styles.paymentValue}>{invoice.routingNumber}</Text>
                                    </View>
                                )}
                            </View>
                        </View>
                    )}

                    {/* Notes */}
                    {invoice.notes && (
                        <View>
                            <Text style={styles.sectionTitle}>Notes</Text>
                            <Text style={styles.notes}>{invoice.notes}</Text>
                        </View>
                    )}
                </View>

                {/* QR Code */}
                {invoice.qrCode && (
                    <View style={styles.qrContainer}>
                        <Image style={styles.qrCode} src={invoice.qrCode} />
                        <Text style={styles.qrText}>Scan to pay</Text>
                    </View>
                )}
            </Page>
        </Document>
    );
};

export type { InvoiceData, LineItem };
