import { z } from "zod3";
import type { CatalogDefinitions } from "@copilotkit/a2ui-renderer";

/**
 * Luvelo A2UI component contract: names, prop schemas and descriptions the agent sees
 * (sent as context by `<CopilotKitProvider a2ui={{ includeSchema: true }} />`).
 */

const tag = z.object({
    label: z.string(),
    variant: z
        .enum(["success", "info", "warning", "danger", "neutral"])
        .optional()
        .describe("Tag color: success=green, info=blue, warning=amber, danger=red, neutral=grey"),
});

const row = z.object({ label: z.string(), value: z.string() });

const slice = z.object({
    label: z.string(),
    value: z.number(),
    color: z.string().optional().describe("Optional hex color, e.g. #2563EB"),
});

const point = z.object({
    label: z.string().describe("X-axis label, e.g. a month or date"),
    value: z.number(),
});

export const luveloA2uiDefinitions = {
    Column: {
        description: "Layout only: stacks several components vertically. Use as the root when showing more than one component.",
        props: z.object({
            children: z.array(z.string()).describe("Ids of the child components, in order"),
        }),
    },
    Card: {
        description: "General information card: title, optional subtitle, tag, body text, label/value rows and footer. For a patient or person, set avatar to show a round avatar beside the title.",
        props: z.object({
            title: z.string(),
            icon: z.string().optional().describe("Icon name (bed, activity, heart, pill, calendar, clock, stethoscope, droplet, food, walk, thermometer, syringe, flask, weight, moon, sun, user, phone, bell, file, hospital, check, mail, location, money, shield, id, alert, box). Omit to pick from the text."),
            avatar: z.string().optional().describe("Photo URL (https:// or data:image), or \"initials\" to show the title's initials, or the person's name to show its initials. Use for patient or person cards."),
            subtitle: z.string().optional(),
            tag: tag.optional(),
            body: z.string().optional(),
            rows: z.array(row).optional().describe("Label/value pairs shown as a list"),
            footer: z.string().optional(),
        }),
    },
    Accordion: {
        description: "Collapsible sections. Use for grouped details, FAQs, or long content split by topic.",
        props: z.object({
            title: z.string().optional(),
            items: z.array(
                z.object({
                    heading: z.string(),
                    body: z.string().optional(),
                    rows: z.array(row).optional(),
                    child: z.string().optional().describe("Id of another component (table, chart, list) to show inside this section"),
                    tag: tag.optional(),
                    defaultOpen: z.boolean().optional(),
                })
            ),
        }),
    },
    ProgressCircle: {
        description: "CIRCLE / RING shape (not a bar). One round ring with the percentage in its center. Use ONLY when the user asks for a progress circle, ring, gauge or radial progress, or for ONE headline score. Never for several values; use ProgressBar for those.",
        props: z.object({
            title: z.string().optional(),
            value: z.number().describe("Current value"),
            max: z.number().optional().describe("Maximum value, default 100"),
            caption: z.string().optional(),
        }),
    },
    Timeline: {
        description: "Vertical timeline of dated events, newest first unless order matters. Use for history, activity or events over time.",
        props: z.object({
            title: z.string().optional(),
            items: z.array(
                z.object({
                    icon: z.string().optional().describe("Icon name (bed, activity, heart, pill, calendar, clock, stethoscope, droplet, food, walk, thermometer, syringe, flask, weight, moon, sun, user, phone, bell, file, hospital, check, mail, location, money, shield, id, alert, box). Omit to pick from the text."),
                    date: z.string(),
                    title: z.string(),
                    description: z.string().optional(),
                    tag: tag.optional(),
                })
            ),
        }),
    },
    PieChart: {
        description: "Pie chart showing how a whole splits into parts (shares, distribution). 2-8 slices.",
        props: z.object({
            title: z.string().optional(),
            unit: z.string().optional(),
            data: z.array(slice).describe("2-8 slices, values >= 0"),
        }),
    },
    DonutChart: {
        description: "Donut chart: parts of a whole with a total (or centerLabel) in the middle. 2-8 slices.",
        props: z.object({
            title: z.string().optional(),
            unit: z.string().optional(),
            centerLabel: z.string().optional().describe("Text in the middle; defaults to the total"),
            data: z.array(slice).describe("2-8 slices, values >= 0"),
        }),
    },
    BarChart: {
        description: "Vertical bar chart comparing values across categories.",
        props: z.object({
            title: z.string().optional(),
            unit: z.string().optional(),
            data: z.array(slice).describe("1-12 bars, values >= 0"),
        }),
    },
    ColumnChart: {
        description: "Column chart: vertical columns comparing values across categories or periods (e.g. monthly counts). Use when the user asks for a column chart.",
        props: z.object({
            title: z.string().optional(),
            unit: z.string().optional(),
            data: z.array(slice).describe("1-12 columns, values >= 0"),
        }),
    },
    RadarChart: {
        description: "Radar (spider) chart comparing 1-5 series across 3-10 shared axes (e.g. scores per department for 2020 vs 2021). Hover a point for its value.",
        props: z.object({
            title: z.string().optional(),
            unit: z.string().optional(),
            axes: z.array(z.string()).describe("3-10 axis labels"),
            series: z.array(z.object({
                name: z.string().optional(),
                values: z.array(z.number()).describe("One number per axis, same order"),
                color: z.string().optional(),
            })).describe("1-5 series"),
            max: z.number().optional().describe("Outer ring value; defaults from the data"),
        }),
    },
    Checklist: {
        description: "Read-only checklist: items shown as checked or unchecked boxes set by the agent (e.g. completed tasks, documents received, symptoms present). The user cannot change them.",
        props: z.object({
            title: z.string().optional(),
            items: z.array(z.object({
                label: z.string(),
                checked: z.boolean().describe("true = ticked"),
                note: z.string().optional().describe("Optional small text under the label"),
                icon: z.string().optional().describe("One of: bed, activity, heart, pill, calendar, clock, stethoscope, droplet, food, walk, thermometer, syringe, flask, weight, moon, sun, user, phone, bell, file, hospital, check. Omit to pick from the label."),
                color: z.string().optional().describe("Optional hex color for the icon"),
            })).describe("1-20 items"),
        }),
    },
    TrendCards: {
        description: "One or a group of KPI cards: icon, label, big value, change badge (e.g. 12.5%), period text and a smooth line of the recent data. Color: green = good, yellow = steady/watch, red = bad; set status, or it follows change (and goodWhen).",
        props: z.object({
            title: z.string().optional(),
            items: z.array(z.object({
                label: z.string(),
                value: z.string().describe("Headline number as text, e.g. 24,980"),
                change: z.string().optional().describe("Percent change, e.g. +12.5% or -4.5%"),
                period: z.string().optional().describe("e.g. vs May 5 - May 11"),
                data: z.array(z.number()).describe("4-30 values for the line, oldest first"),
                icon: z.string().optional().describe("Icon name (see IconTiles); omit to pick from the label"),
                status: z.enum(["good", "warning", "bad"]).optional().describe("Overrides the color: good=green, warning=yellow, bad=red"),
                goodWhen: z.enum(["up", "down"]).optional().describe("Whether a rise is good (default up). Use down for things like errors or security events."),
            })).describe("1-8 cards"),
        }),
    },
    StatCards: {
        description: "Grid of solid colored stat cards: each shows a big number, a label and a large icon (e.g. '1165 +' Active Patients, '42' Appointments Today). Numbers count up. Use for headline counts/KPIs.",
        props: z.object({
            title: z.string().optional(),
            items: z.array(z.object({
                value: z.string().describe("The number as text, may include + % $ etc."),
                label: z.string(),
                icon: z.string().optional().describe("Icon name (see IconTiles); omit to pick from the label"),
                color: z.string().optional().describe("Optional hex background"),
            })).describe("1-8 cards"),
        }),
    },
    IconTiles: {
        description: "Row of small cards, each with a colored icon, a title and a subtitle (e.g. routines, schedule items, reminders: 'Bed Time' / '09:00 - 6:00 A.M.'). Pick an icon name per item; the color comes with the icon.",
        props: z.object({
            title: z.string().optional(),
            items: z.array(z.object({
                title: z.string(),
                subtitle: z.string().optional(),
                icon: z.string().optional().describe("One of: bed, activity, heart, pill, calendar, clock, stethoscope, droplet, food, walk, thermometer, syringe, flask, weight, moon, sun, user, phone, bell, file, hospital, check. Omit to pick from the title."),
                color: z.string().optional().describe("Optional hex color for the icon square"),
            })).describe("1-8 tiles"),
        }),
    },
    BreakdownBars: {
        description: "Card of totals, each with a segmented color bar showing its parts (e.g. income per month split by source). Hover a segment for its value. Optional dropdown switches between views (e.g. Monthly / Weekly).",
        props: z.object({
            title: z.string().optional(),
            prefix: z.string().optional().describe("Shown before amounts, e.g. $ or ₹"),
            unit: z.string().optional().describe("Shown after amounts"),
            views: z.array(z.object({
                label: z.string().describe("View name for the dropdown, e.g. Monthly"),
                rows: z.array(z.object({
                    label: z.string().describe("Row caption under the total, e.g. April"),
                    segments: z.array(slice).describe("1-8 parts; the total is their sum"),
                })).describe("1-6 rows"),
            })).describe("1-4 views; the first is shown"),
        }),
    },
    Heatmap: {
        description: "Heatmap grid: rows x columns of numbers shown as color intensity (e.g. activity by weekday and hour). Darker = higher.",
        props: z.object({
            title: z.string().optional(),
            unit: z.string().optional(),
            rows: z.array(z.string()).describe("Row labels, top to bottom (e.g. Sun..Mon), 1-12"),
            columns: z.array(z.string()).describe("Column labels, left to right (e.g. 12 AM..10 PM), 1-24"),
            values: z.array(z.array(z.number())).describe("One array per row, one number per column, values >= 0"),
        }),
    },
    MultiSeriesChart: {
        description: "Multi-series chart comparing 2-8 series over the same categories (e.g. visits per month for 2024 vs 2025, or systolic vs diastolic BP over time). type: bar (grouped bars), stacked (stacked bars), line, area, or combo (each series sets type bar or line). Click the legend to hide/show a series; hover a category to see all values.",
        props: z.object({
            title: z.string().optional(),
            unit: z.string().optional(),
            type: z.enum(["bar", "stacked", "line", "area", "combo"]).optional().describe("Defaults to bar"),
            categories: z.array(z.string()).describe("X-axis labels in order, 1-24"),
            series: z.array(z.object({
                name: z.string().optional(),
                values: z.array(z.number()).describe("One number per category, same order"),
                color: z.string().optional(),
                type: z.enum(["bar", "line"]).optional().describe("Only for type combo"),
            })).describe("1-8 series"),
        }),
    },
    LineChart: {
        description: "Line graph of a value changing over time or ordered categories (trends).",
        props: z.object({
            title: z.string().optional(),
            unit: z.string().optional(),
            data: z.array(point).describe("2-24 points in order"),
        }),
    },
    AreaChart: {
        description: "Area chart: a line graph with the area under it filled. Use for volumes or totals over time.",
        props: z.object({
            title: z.string().optional(),
            unit: z.string().optional(),
            data: z.array(point).describe("2-24 points in order"),
        }),
    },
    DataTable: {
        description: "Table of records with columns. A column named Status (or any cell given a tag) is shown as a colored badge. Click a header to sort.",
        props: z.object({
            title: z.string().optional(),
            columns: z.array(z.string()).describe("1-8 column headings"),
            rows: z.array(
                z.object({
                    cells: z.array(z.string()).describe("Same count and order as columns"),
                    tag: tag.optional().describe("Optional badge shown in the last column instead of its text"),
                })
            ),
            showIndex: z.boolean().optional().describe("Show a # row-number column"),
        }),
    },
    DataGrid: {
        description: "Interactive data grid for larger record sets: typed columns (number, currency, percent, date, status badge, progress bar), search, sortable headers, show/hide columns, compact view, CSV export, optional row checkboxes and a totals row. Use when the user asks for a data grid or a rich/editable-looking table.",
        props: z.object({
            title: z.string().optional(),
            placeholder: z.string().optional().describe("Search box hint"),
            columns: z.array(z.object({
                key: z.string().describe("Field name used in each row object"),
                label: z.string().optional().describe("Header text; defaults to key"),
                type: z.enum(["text", "number", "currency", "percent", "date", "status", "progress"]).optional().describe("How cells are shown; default text"),
                align: z.enum(["left", "center", "right"]).optional(),
                prefix: z.string().optional().describe("Currency symbol for type currency, e.g. $ or ₹"),
            })).describe("1-12 columns"),
            rows: z.array(z.record(z.string(), z.unknown())).describe("Row objects keyed by column key; values are strings or numbers (progress/percent 0-100)"),
            selectable: z.boolean().optional().describe("Show row checkboxes"),
            showTotals: z.boolean().optional().describe("Show a totals row for number and currency columns"),
        }),
    },
    SearchTable: {
        description: "Table of records with a search box that filters rows as the user types, plus sortable headers. Use when the user asks for a search table / searchable table, or for long tables.",
        props: z.object({
            title: z.string().optional(),
            placeholder: z.string().optional().describe("Search box hint, e.g. Search visits..."),
            columns: z.array(z.string()).describe("1-8 column headings"),
            rows: z.array(
                z.object({
                    cells: z.array(z.string()).describe("Same count and order as columns"),
                    tag: tag.optional().describe("Optional badge shown in the last column instead of its text"),
                })
            ),
            showIndex: z.boolean().optional().describe("Show a # row-number column"),
        }),
    },
    List: {
        description: "Normal list of records: each row has a bold title, optional subtitle and optional right-side meta text or tag. No icons, no expand. Use when the user asks for a list.",
        props: z.object({
            title: z.string().optional(),
            items: z.array(
                z.object({
                    title: z.string(),
                    subtitle: z.string().optional(),
                    meta: z.string().optional().describe("Short right-aligned text, e.g. a date"),
                    tag: tag.optional(),
                })
            ),
        }),
    },
    DataList: {
        description: "List of records with icon, title, optional subtitle and chevron. Clicking a row expands its details.",
        props: z.object({
            title: z.string().optional(),
            items: z.array(
                z.object({
                    title: z.string(),
                    subtitle: z.string().optional(),
                    icon: z.string().optional().describe("Icon name (bed, activity, heart, pill, calendar, clock, stethoscope, droplet, food, walk, thermometer, syringe, flask, weight, moon, sun, user, phone, bell, file, hospital, check, mail, location, money, shield, id, alert, box). Omit to pick from the text."),
                    details: z.string().optional().describe("Shown when the row is expanded"),
                    tag: tag.optional(),
                })
            ),
        }),
    },
    SimpleList: {
        description: "Plain short unordered list with round dots.",
        props: z.object({
            title: z.string().optional(),
            items: z.array(z.string()),
        }),
    },
    BulletList: {
        description: "Key points, highlights or recommendations with square bullets.",
        props: z.object({
            title: z.string().optional(),
            items: z.array(z.string()),
        }),
    },
    NumberedList: {
        description: "Ordered steps, instructions or rankings (1. 2. 3.).",
        props: z.object({
            title: z.string().optional(),
            items: z.array(
                z.object({
                    title: z.string(),
                    description: z.string().optional(),
                })
            ),
        }),
    },
    Tabs: {
        description: "Tabbed panels (e.g. Overview / Details / History). Each tab shows text, label/value rows, and/or another component by id (child), e.g. a DataTable or chart.",
        props: z.object({
            title: z.string().optional(),
            tabs: z.array(
                z.object({
                    label: z.string(),
                    body: z.string().optional(),
                    rows: z.array(row).optional(),
                    child: z.string().optional().describe("Id of another component to show inside this tab"),
                })
            ).describe("2-6 tabs"),
        }),
    },
    Alert: {
        description: "Important message the user must notice: error, warning, success confirmation or urgent info.",
        props: z.object({
            severity: z.enum(["error", "warning", "success", "info"]),
            title: z.string().optional(),
            message: z.string(),
            dismissible: z.boolean().optional().describe("Show a close button"),
        }),
    },
    KeyValue: {
        description: "Label : value pairs (e.g. ID : 1001, Type : Standard). A pair may show its value as a colored tag (e.g. Status : Active).",
        props: z.object({
            title: z.string().optional(),
            pairs: z.array(
                z.object({
                    label: z.string(),
                    value: z.string().optional(),
                    icon: z.string().optional().describe("Icon name (bed, activity, heart, pill, calendar, clock, stethoscope, droplet, food, walk, thermometer, syringe, flask, weight, moon, sun, user, phone, bell, file, hospital, check, mail, location, money, shield, id, alert, box). Omit to pick from the text."),
                    tag: tag.optional().describe("Show the value as a colored badge instead of text"),
                    note: z.string().optional().describe("Reason or details for an affirmative value (Yes/True), shown as a small paragraph under the row. Only when the data gives one; never for No/False."),
                })
            ),
            summary: z.string().optional().describe("Short plain-text clinical summary shown under the pairs, written only from facts in the data."),
        }),
    },
    ProgressBar: {
        description: "STRAIGHT HORIZONTAL BAR shape (not a circle). A filled line with the percentage at its right end; can stack several labeled bars. Use when the user asks for a progress bar, or to compare progress of several items (tasks, goals, steps). Not for a ring; use ProgressCircle for that.",
        props: z.object({
            title: z.string().optional(),
            items: z.array(
                z.object({
                    label: z.string().optional(),
                    value: z.number(),
                    max: z.number().optional().describe("Maximum value, default 100"),
                    status: z.enum(["success", "info", "warning", "danger"]).optional().describe("Bar color, default info (blue)"),
                })
            ),
        }),
    },
    SearchList: {
        description: "List with a search box that filters the items as the user types. Use for longer lists the user may want to search.",
        props: z.object({
            title: z.string().optional(),
            placeholder: z.string().optional(),
            items: z.array(
                z.object({
                    title: z.string(),
                    subtitle: z.string().optional(),
                    tag: tag.optional(),
                })
            ),
        }),
    },
} satisfies CatalogDefinitions;

export const LUVELO_A2UI_COMPONENT_NAMES = Object.keys(luveloA2uiDefinitions);

export const LUVELO_A2UI_CATALOG_ID = "https://luvelo.app/a2ui/catalogs/generic/v1";
