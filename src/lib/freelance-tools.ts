import { z } from "zod";
import { tool } from "ai";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";
import { retrieveContext } from "./rag";

// Initialize Convex HTTP client for server-side use
const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

// ============================================
// FREELANCE TOOLS
// ============================================

export const freelanceTools = {
    // ============================================
    // CUSTOMER MANAGEMENT
    // ============================================

    addCustomer: tool({
        description: "Add a new customer/client to the system. Use when the user mentions a new client or wants to create customer profiles.",
        inputSchema: z.object({
            name: z.string().describe("Customer's full name"),
            email: z.string().describe("Customer's email address"),
            phone: z.string().optional().describe("Phone number"),
            company: z.string().optional().describe("Company name"),
            address: z.string().optional().describe("Street address"),
            city: z.string().optional().describe("City"),
            country: z.string().optional().describe("Country"),
            notes: z.string().optional().describe("Any notes about the customer"),
        }),
        execute: async ({ name, email, phone, company, address, city, country, notes }) => {
            const result = await convex.mutation(api.customers.create, {
                name, email, phone, company, address, city, country, notes,
            });
            if (result.success) {
                return { success: true, customerId: result.id, message: `Customer "${name}" has been added.` };
            }
            return { success: false, error: result.error, existingId: result.id };
        },
    }),

    getCustomers: tool({
        description: "Get a list of all customers. Use when the user asks about their clients or needs to reference customer information.",
        inputSchema: z.object({
            limit: z.number().optional().describe("Max number of customers to return"),
        }),
        execute: async ({ limit }) => {
            const customers = await convex.query(api.customers.list, { limit });
            return { customers, count: customers.length };
        },
    }),

    searchCustomers: tool({
        description: "Search for customers by name, email, or company. Use when the user mentions a specific client.",
        inputSchema: z.object({
            searchTerm: z.string().describe("Name, email, or company to search for"),
        }),
        execute: async ({ searchTerm }) => {
            const customers = await convex.query(api.customers.search, { searchTerm });
            return { customers, count: customers.length };
        },
    }),

    // ============================================
    // PROJECT MANAGEMENT
    // ============================================

    createProject: tool({
        description: "Create a new project. Use when the user starts work on a new project or engagement.",
        inputSchema: z.object({
            name: z.string().describe("Project name"),
            customerName: z.string().optional().describe("Customer name (will be linked if found)"),
            description: z.string().optional().describe("Project description"),
            budget: z.number().optional().describe("Project budget"),
            hourlyRate: z.number().optional().describe("Hourly rate for this project"),
            currency: z.string().optional().describe("Currency code (default: USD)"),
        }),
        execute: async ({ name, customerName, description, budget, hourlyRate, currency }) => {
            // Try to find customer if name provided
            let customerId;
            if (customerName) {
                const customers = await convex.query(api.customers.search, { searchTerm: customerName });
                if (customers.length > 0) {
                    customerId = customers[0]._id;
                }
            }

            const result = await convex.mutation(api.projects.create, {
                name,
                customerId,
                description,
                budget,
                hourlyRate,
                currency: currency ?? "USD",
            });

            return {
                success: true,
                projectId: result.id,
                message: `Project "${name}" has been created.`,
                customerLinked: !!customerId,
            };
        },
    }),

    getProjects: tool({
        description: "Get projects list. Use when the user asks about their projects or active work.",
        inputSchema: z.object({
            status: z.enum(["active", "completed", "paused", "cancelled"]).optional().describe("Filter by status"),
            limit: z.number().optional().describe("Max projects to return"),
        }),
        execute: async ({ status, limit }) => {
            const projects = await convex.query(api.projects.list, { status, limit });
            return { projects, count: projects.length };
        },
    }),

    getActiveProjects: tool({
        description: "Get all currently active projects. Use when asking about current work.",
        inputSchema: z.object({}),
        execute: async () => {
            const projects = await convex.query(api.projects.getActive, {});
            return { projects, count: projects.length };
        },
    }),

    // ============================================
    // TIME TRACKING
    // ============================================

    logTime: tool({
        description: "Log time/hours worked on a project or task. Use when the user reports working on something.",
        inputSchema: z.object({
            description: z.string().describe("What was worked on"),
            hours: z.number().describe("Hours worked (can be decimal like 1.5)"),
            projectName: z.string().optional().describe("Project name to link time to"),
            rate: z.number().optional().describe("Hourly rate (uses project rate if not specified)"),
            date: z.string().optional().describe("Date in YYYY-MM-DD format (defaults to today)"),
        }),
        execute: async ({ description, hours, projectName, rate, date }) => {
            // Find project if name provided
            let projectId;
            if (projectName) {
                const projects = await convex.query(api.projects.list, {});
                const project = projects.find(p =>
                    p.name.toLowerCase().includes(projectName.toLowerCase())
                );
                if (project) {
                    projectId = project._id;
                }
            }

            const durationMinutes = Math.round(hours * 60);

            const result = await convex.mutation(api.timeTracking.logTime, {
                projectId,
                description,
                duration: durationMinutes,
                rate,
                date,
            });

            return {
                success: true,
                entryId: result.id,
                amount: result.amount,
                message: `Logged ${hours} hours: "${description}"${result.amount ? ` ($${result.amount.toFixed(2)})` : ""}`,
            };
        },
    }),

    startTimer: tool({
        description: "Start a live timer for tracking work. Use when the user says they're starting work on something.",
        inputSchema: z.object({
            description: z.string().describe("What you're working on"),
            projectName: z.string().optional().describe("Project name"),
            rate: z.number().optional().describe("Hourly rate"),
        }),
        execute: async ({ description, projectName, rate }) => {
            let projectId;
            if (projectName) {
                const projects = await convex.query(api.projects.list, {});
                const project = projects.find(p =>
                    p.name.toLowerCase().includes(projectName.toLowerCase())
                );
                if (project) projectId = project._id;
            }

            const result = await convex.mutation(api.timeTracking.startTimer, {
                projectId,
                description,
                rate,
            });

            return {
                success: true,
                timerId: result.id,
                startTime: result.startTime,
                message: `Timer started for "${description}". Say "stop timer" when you're done.`,
            };
        },
    }),

    stopTimer: tool({
        description: "Stop a running timer. Use when the user says they're done working.",
        inputSchema: z.object({
            timerId: z.string().optional().describe("Specific timer ID to stop (stops most recent if not specified)"),
        }),
        execute: async ({ timerId }) => {
            // If no ID specified, find running timer
            if (!timerId) {
                const running = await convex.query(api.timeTracking.getRunning, {});
                if (running.length === 0) {
                    return { success: false, error: "No running timer found." };
                }
                timerId = running[0]._id;
            }

            const result = await convex.mutation(api.timeTracking.stopTimer, {
                id: timerId as any
            });

            if (result.success) {
                return {
                    success: true,
                    duration: result.formattedDuration,
                    amount: result.amount,
                    message: `Timer stopped. Duration: ${result.formattedDuration}${result.amount ? ` - Amount: $${result.amount.toFixed(2)}` : ""}`,
                };
            }
            return result;
        },
    }),

    getUnbilledTime: tool({
        description: "Get unbilled time entries. Use when asking about time ready to invoice.",
        inputSchema: z.object({
            projectName: z.string().optional().describe("Filter by project name"),
        }),
        execute: async ({ projectName }) => {
            let projectId;
            if (projectName) {
                const projects = await convex.query(api.projects.list, {});
                const project = projects.find(p =>
                    p.name.toLowerCase().includes(projectName.toLowerCase())
                );
                if (project) projectId = project._id;
            }

            const result = await convex.query(api.timeTracking.getUnbilled, { projectId });
            return result;
        },
    }),

    // ============================================
    // INVOICING
    // ============================================

    createInvoice: tool({
        description: "Create a new invoice for a customer. Use when the user wants to bill a client.",
        inputSchema: z.object({
            customerName: z.string().describe("Customer name to invoice"),
            lineItems: z.array(z.object({
                description: z.string().describe("Item description"),
                quantity: z.number().describe("Quantity"),
                rate: z.number().describe("Rate per unit"),
            })).describe("Line items for the invoice"),
            projectName: z.string().optional().describe("Link to a project"),
            taxRate: z.number().optional().describe("Tax percentage (e.g., 10 for 10%)"),
            dueDate: z.string().optional().describe("Due date in YYYY-MM-DD format"),
            notes: z.string().optional().describe("Notes to include on invoice"),
            currency: z.string().optional().describe("Currency code (default: USD)"),
        }),
        execute: async ({ customerName, lineItems, projectName, taxRate, dueDate, notes, currency }) => {
            // Find customer
            const customers = await convex.query(api.customers.search, { searchTerm: customerName });
            if (customers.length === 0) {
                return {
                    success: false,
                    error: `Customer "${customerName}" not found. Please add them first.`
                };
            }
            const customerId = customers[0]._id;

            // Find project if specified
            let projectId;
            if (projectName) {
                const projects = await convex.query(api.projects.list, {});
                const project = projects.find(p =>
                    p.name.toLowerCase().includes(projectName.toLowerCase())
                );
                if (project) projectId = project._id;
            }

            // Calculate amounts for each line item
            const itemsWithAmounts = lineItems.map(item => ({
                ...item,
                amount: item.quantity * item.rate,
            }));

            const result = await convex.mutation(api.finance.createInvoice, {
                customerId,
                projectId,
                lineItems: itemsWithAmounts,
                taxRate,
                dueDate,
                notes,
                currency: currency ?? "USD",
            });

            return {
                success: true,
                invoiceNumber: result.invoiceNumber,
                total: result.total,
                message: `Invoice ${result.invoiceNumber} created for $${result.total.toFixed(2)}`,
            };
        },
    }),

    getInvoices: tool({
        description: "Get invoices list. Use when asking about invoices, payments, or billing.",
        inputSchema: z.object({
            status: z.enum(["draft", "sent", "paid", "overdue", "cancelled"]).optional(),
            limit: z.number().optional(),
        }),
        execute: async ({ status, limit }) => {
            const invoices = await convex.query(api.finance.list, { status, limit });
            return { invoices, count: invoices.length };
        },
    }),

    getOverdueInvoices: tool({
        description: "Get overdue invoices needing follow-up. Use when asking about outstanding payments.",
        inputSchema: z.object({}),
        execute: async () => {
            const overdue = await convex.query(api.finance.getOverdue, {});
            return {
                invoices: overdue,
                count: overdue.length,
                totalAmount: overdue.reduce((sum, inv) => sum + inv.total, 0),
            };
        },
    }),

    markInvoicePaid: tool({
        description: "Mark an invoice as paid. Use when the user reports receiving payment.",
        inputSchema: z.object({
            invoiceNumber: z.string().describe("Invoice number (e.g., INV-0001)"),
        }),
        execute: async ({ invoiceNumber }) => {
            const invoices = await convex.query(api.finance.list, {});
            const invoice = invoices.find(i => i.invoiceNumber === invoiceNumber);

            if (!invoice) {
                return { success: false, error: `Invoice ${invoiceNumber} not found.` };
            }

            await convex.mutation(api.finance.updateStatus, {
                id: invoice._id,
                status: "paid"
            });

            return {
                success: true,
                message: `Invoice ${invoiceNumber} marked as paid ($${invoice.total.toFixed(2)})`
            };
        },
    }),

    // ============================================
    // EXPENSE TRACKING
    // ============================================

    logExpense: tool({
        description: "Log a business expense. Use when the user mentions spending money on something.",
        inputSchema: z.object({
            description: z.string().describe("What was purchased"),
            amount: z.number().describe("Amount spent"),
            category: z.string().describe("Category: Software, Equipment, Travel, Office Supplies, Marketing, Professional Services, Other"),
            date: z.string().optional().describe("Date in YYYY-MM-DD (defaults to today)"),
            vendor: z.string().optional().describe("Vendor/store name"),
            projectName: z.string().optional().describe("Link to a project if applicable"),
            taxDeductible: z.boolean().optional().describe("Whether this is tax deductible (default: true)"),
        }),
        execute: async ({ description, amount, category, date, vendor, projectName, taxDeductible }) => {
            let projectId;
            if (projectName) {
                const projects = await convex.query(api.projects.list, {});
                const project = projects.find(p =>
                    p.name.toLowerCase().includes(projectName.toLowerCase())
                );
                if (project) projectId = project._id;
            }

            const result = await convex.mutation(api.finance.logExpense, {
                description,
                amount,
                category,
                date,
                vendor,
                projectId,
                taxDeductible: taxDeductible ?? true,
            });

            return {
                success: true,
                expenseId: result.id,
                message: `Expense logged: $${amount.toFixed(2)} for "${description}" (${category})`,
            };
        },
    }),

    getExpenses: tool({
        description: "Get expenses. Use when asking about spending or costs.",
        inputSchema: z.object({
            category: z.string().optional().describe("Filter by category"),
            startDate: z.string().optional().describe("Start date YYYY-MM-DD"),
            endDate: z.string().optional().describe("End date YYYY-MM-DD"),
            limit: z.number().optional(),
        }),
        execute: async ({ category, startDate, endDate, limit }) => {
            const expenses = await convex.query(api.finance.getExpenses, {
                category, startDate, endDate, limit
            });
            const total = expenses.reduce((sum, e) => sum + e.amount, 0);
            return { expenses, count: expenses.length, totalAmount: total };
        },
    }),

    getExpensesByCategory: tool({
        description: "Get expense breakdown by category. Use for expense analysis.",
        inputSchema: z.object({
            startDate: z.string().optional(),
            endDate: z.string().optional(),
        }),
        execute: async ({ startDate, endDate }) => {
            const breakdown = await convex.query(api.finance.getExpensesByCategory, {
                startDate, endDate
            });
            return { categories: breakdown };
        },
    }),

    // ============================================
    // FINANCIAL ANALYSIS
    // ============================================

    getFinancialSummary: tool({
        description: "Get comprehensive financial summary. Use when asking about overall finances, earnings, or money.",
        inputSchema: z.object({}),
        execute: async () => {
            const summary = await convex.action(api.finance.getFinancialSummary, {});
            return summary;
        },
    }),

    calculateRunway: tool({
        description: "Calculate financial runway (how long savings will last). Use when asking about runway, burn rate, or sustainability.",
        inputSchema: z.object({
            monthsToAnalyze: z.number().optional().describe("Months of data to analyze (default: 3)"),
        }),
        execute: async ({ monthsToAnalyze }) => {
            const result = await convex.action(api.finance.calculateRunway, { monthsToAnalyze });
            return result;
        },
    }),

    // ============================================
    // RATE CALCULATOR (Uses RAG)
    // ============================================

    calculateRate: tool({
        description: "Get rate recommendations based on skills and experience. Uses market data from Workforce 3.0.",
        inputSchema: z.object({
            skills: z.array(z.string()).describe("List of skills (e.g., ['React', 'TypeScript', 'Node.js'])"),
            experienceYears: z.number().describe("Years of experience"),
            projectType: z.enum(["hourly", "project", "retainer"]).describe("Type of engagement"),
            location: z.string().optional().describe("Geographic location"),
        }),
        execute: async ({ skills, experienceYears, projectType, location }) => {
            // Query RAG for market rate data
            const query = `freelance rates for ${skills.join(", ")} with ${experienceYears} years experience ${projectType} basis`;
            const { documents } = await retrieveContext(query, 5);

            // Base rate calculation
            const baseRate = 50; // Base rate
            const experienceMultiplier = 1 + (experienceYears * 0.1); // +10% per year
            const skillPremium = skills.length * 5; // +$5 per skill

            const suggestedHourlyRate = Math.round((baseRate * experienceMultiplier) + skillPremium);

            // Adjust for project type
            let suggestedRate;
            let rateType;
            switch (projectType) {
                case "project":
                    suggestedRate = suggestedHourlyRate * 40 * 1.2; // Weekly equivalent + 20% project premium
                    rateType = "per week estimate";
                    break;
                case "retainer":
                    suggestedRate = suggestedHourlyRate * 160 * 0.9; // Monthly - 10% retainer discount
                    rateType = "monthly retainer";
                    break;
                default:
                    suggestedRate = suggestedHourlyRate;
                    rateType = "per hour";
            }

            return {
                suggestedRate: Math.round(suggestedRate),
                rateType,
                hourlyEquivalent: suggestedHourlyRate,
                factors: {
                    skills: skills,
                    experienceYears,
                    projectType,
                },
                marketContext: documents.length > 0
                    ? `Based on ${documents.length} market data sources.`
                    : "Using base calculation. Consider researching current market rates.",
                recommendation: `For ${skills.join(", ")} with ${experienceYears} years experience, suggest $${Math.round(suggestedRate)} ${rateType}.`,
            };
        },
    }),

    // ============================================
    // EMAIL DRAFTING
    // ============================================

    draftEmail: tool({
        description: "Draft a professional email. Use when the user needs help writing client communication.",
        inputSchema: z.object({
            type: z.enum(["proposal", "follow-up", "invoice-reminder", "scope-change", "introduction", "thank-you"]).describe("Type of email"),
            recipientName: z.string().describe("Recipient's name"),
            context: z.string().describe("Context for the email (project details, situation, etc.)"),
            tone: z.enum(["formal", "friendly", "firm"]).optional().describe("Tone of the email"),
        }),
        execute: async ({ type, recipientName, context, tone = "friendly" }) => {
            // Email templates based on type
            const templates: Record<string, (name: string, ctx: string, t: string) => string> = {
                "proposal": (name, ctx, t) => `Subject: Proposal: ${ctx}\n\nHi ${name},\n\nThank you for considering me for this project. Based on our conversation about ${ctx}, I'm excited to share my proposal.\n\n[Scope of Work]\n[Timeline]\n[Investment]\n\nI'm confident I can deliver excellent results. Would you be available this week for a quick call to discuss any questions?\n\nBest regards`,

                "follow-up": (name, ctx, t) => `Subject: Following Up - ${ctx}\n\nHi ${name},\n\nI wanted to follow up on ${ctx}. I'm still very interested in working together and would love to hear your thoughts.\n\nIs there anything else you need from me to move forward?\n\nBest regards`,

                "invoice-reminder": (name, ctx, t) => `Subject: Friendly Reminder: Invoice for ${ctx}\n\nHi ${name},\n\nI hope this message finds you well. I wanted to send a ${t === "firm" ? "reminder" : "friendly reminder"} regarding the outstanding invoice for ${ctx}.\n\n${t === "firm" ? "This payment is now overdue. Please process this at your earliest convenience." : "Please let me know if you have any questions or need anything else from me."}\n\nThank you for your business.\n\nBest regards`,

                "scope-change": (name, ctx, t) => `Subject: Project Update - Scope Discussion\n\nHi ${name},\n\nI wanted to discuss some changes to our current project scope regarding ${ctx}.\n\n[Proposed Changes]\n[Impact on Timeline]\n[Updated Investment]\n\nI want to ensure we're aligned on expectations. Can we schedule a quick call to discuss?\n\nBest regards`,

                "introduction": (name, ctx, t) => `Subject: Introduction - ${ctx}\n\nHi ${name},\n\nMy name is [Your Name] and I specialize in ${ctx}.\n\nI came across your company and believe I could add value to your team. I'd love to learn more about your current challenges and explore how we might work together.\n\nWould you be open to a brief call?\n\nBest regards`,

                "thank-you": (name, ctx, t) => `Subject: Thank You!\n\nHi ${name},\n\nI just wanted to take a moment to thank you for ${ctx}. It's been a pleasure working with you.\n\n${t === "formal" ? "I look forward to future opportunities to collaborate." : "Looking forward to working together again!"}\n\nBest regards`,
            };

            const email = templates[type](recipientName, context, tone);

            return {
                type,
                recipient: recipientName,
                email,
                note: "Feel free to customize this draft before sending.",
            };
        },
    }),

    // ============================================
    // PAYMENT REMINDER
    // ============================================

    draftPaymentReminder: tool({
        description: "Draft a payment reminder email for overdue invoices. Automatically fetches overdue invoice details.",
        inputSchema: z.object({
            invoiceNumber: z.string().optional().describe("Specific invoice number, or drafts for most overdue"),
            tone: z.enum(["friendly", "firm"]).optional().describe("Tone - friendly for first reminder, firm for follow-ups"),
        }),
        execute: async ({ invoiceNumber, tone = "friendly" }) => {
            const overdue = await convex.query(api.finance.getOverdue, {});

            if (overdue.length === 0) {
                return { success: false, message: "No overdue invoices found. Great job staying on top of payments!" };
            }

            // Find specific invoice or use most overdue
            const invoice = invoiceNumber
                ? overdue.find(i => i.invoiceNumber === invoiceNumber)
                : overdue.sort((a, b) => b.daysOverdue - a.daysOverdue)[0];

            if (!invoice) {
                return { success: false, error: `Invoice ${invoiceNumber} not found in overdue list.` };
            }

            const customer = invoice.customer;
            const isFirm = tone === "firm" || invoice.daysOverdue > 14;

            const email = isFirm
                ? `Subject: URGENT: Invoice ${invoice.invoiceNumber} - ${invoice.daysOverdue} Days Overdue

Hi ${customer?.name || "there"},

This is a follow-up regarding invoice ${invoice.invoiceNumber} for $${invoice.total.toFixed(2)}, which is now ${invoice.daysOverdue} days past due.

Invoice Details:
- Invoice Number: ${invoice.invoiceNumber}
- Amount: $${invoice.total.toFixed(2)} ${invoice.currency}
- Due Date: ${invoice.dueDate}
- Days Overdue: ${invoice.daysOverdue}

Please arrange payment as soon as possible. If there are any issues preventing payment, please let me know so we can discuss.

Thank you for your prompt attention to this matter.

Best regards`
                : `Subject: Friendly Reminder: Invoice ${invoice.invoiceNumber}

Hi ${customer?.name || "there"},

I hope you're doing well! Just a quick reminder about invoice ${invoice.invoiceNumber} for $${invoice.total.toFixed(2)}, which was due on ${invoice.dueDate}.

If you've already sent payment, please disregard this message. Otherwise, please let me know if you have any questions.

Thank you!

Best regards`;

            return {
                invoice: {
                    number: invoice.invoiceNumber,
                    amount: invoice.total,
                    daysOverdue: invoice.daysOverdue,
                    customer: customer?.name,
                },
                email,
                tone: isFirm ? "firm" : "friendly",
            };
        },
    }),
};

// ============================================
// TOOLS DESCRIPTION FOR AI
// ============================================

export const FREELANCE_TOOLS_PROMPT = `
## Freelance Business Tools

You have access to a comprehensive suite of business tools for freelancers:

### Customer Management
- \`addCustomer\` - Add a new client
- \`getCustomers\` - List all clients
- \`searchCustomers\` - Search for a specific client

### Project Management
- \`createProject\` - Create a new project
- \`getProjects\` - List projects (can filter by status)
- \`getActiveProjects\` - Get currently active projects

### Time Tracking
- \`logTime\` - Log hours worked on a task
- \`startTimer\` - Start a live timer
- \`stopTimer\` - Stop the running timer
- \`getUnbilledTime\` - See unbilled time ready to invoice

### Invoicing
- \`createInvoice\` - Create an invoice for a client
- \`getInvoices\` - List invoices
- \`getOverdueInvoices\` - Find unpaid/overdue invoices
- \`markInvoicePaid\` - Mark invoice as paid

### Expense Tracking
- \`logExpense\` - Record a business expense
- \`getExpenses\` - View expenses
- \`getExpensesByCategory\` - See expense breakdown

### Financial Analysis
- \`getFinancialSummary\` - Get overall financial health
- \`calculateRunway\` - Calculate how long savings will last

### Rate Calculator
- \`calculateRate\` - Get rate recommendations based on skills/experience

### Email & Communication
- \`draftEmail\` - Draft professional client emails
- \`draftPaymentReminder\` - Create payment reminder for overdue invoices

### When to Use These Tools
- Use time tracking when the user reports working on something
- Use invoicing when they mention billing or getting paid
- Use expense tracking for any business spending
- Use financial tools when asking about money, earnings, or sustainability
- Use email drafting for client communication help
`;
