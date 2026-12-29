import { jsPDF } from "jspdf";

// jsPDF's built-in font has no emoji/Tamil glyphs, so keep printable Latin text.
const clean = (value) =>
  String(value ?? "")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/₹/g, "Rs. ")
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "")
    .replace(/[ \t]+$/gm, "");

const officesOf = (company) =>
  company.requested_location_offices?.length
    ? company.requested_location_offices
    : company.office_locations || [];

// Plain text used by the Copy button.
export function reportText(data) {
  const companies = (data.companies || []).map((item, index) => {
    const company = item.company || {};
    return [
      `${index + 1}. ${company.company_name || "Unknown company"}`,
      company.industry && `Industry: ${company.industry}`,
      company.description,
      officesOf(company).length && `Office: ${officesOf(company).join(" | ")}`,
      company.website && `Website: ${company.website}`,
    ]
      .filter(Boolean)
      .join("\n");
  });

  return [...companies, data.analysis].filter(Boolean).join("\n\n");
}

export function downloadReportPdf(data) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 48;
  const width = doc.internal.pageSize.getWidth() - margin * 2;
  const bottom = doc.internal.pageSize.getHeight() - margin;
  let y = margin;

  const write = (text, { size = 10, bold = false, gap = 4, indent = 0 } = {}) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    for (const line of doc.splitTextToSize(clean(text), width - indent)) {
      if (y > bottom) {
        doc.addPage();
        y = margin;
      }
      doc.text(line, margin + indent, y);
      y += size * 1.4;
    }
    y += gap;
  };

  write("Company Research Report", { size: 18, bold: true, gap: 2 });
  write(
    `Date: ${new Date().toLocaleDateString("en-IN")}   Requested: ${data.requested_count}   Found: ${data.companies_found}`,
    { gap: 14 }
  );

  (data.companies || []).forEach((item, index) => {
    const company = item.company || {};
    write(`${index + 1}. ${company.company_name || "Unknown company"}`, {
      size: 13,
      bold: true,
    });
    if (company.industry) write(`Industry: ${company.industry}`);
    if (company.description) write(company.description);
    if (company.ai_services?.length)
      write(`AI services: ${company.ai_services.join(", ")}`);
    if (officesOf(company).length)
      write(`Office: ${officesOf(company).join(" | ")}`);
    if (company.website) write(`Website: ${company.website}`);
    y += 10;
  });

  // Turn the report's markdown into headings and bullets.
  for (const raw of (data.analysis || "").split("\n")) {
    if (!raw.trim()) continue;
    const line = raw.replace(/\*\*|__|`/g, "").replace(/\[(.*?)\]\((.*?)\)/g, "$1 ($2)");
    const heading = line.match(/^\s*(#{1,6})\s+(.*)/);
    const bullet = line.match(/^(\s*)[-*]\s+(.*)/);

    if (heading) {
      y += 6;
      write(heading[2], { size: heading[1].length === 1 ? 15 : 12, bold: true });
    } else if (bullet) {
      write(`• ${bullet[2]}`.replace("•", "-"), {
        indent: 10 + bullet[1].length * 5,
        gap: 1,
      });
    } else {
      write(line.trim());
    }
  }

  doc.save(`company-research-${new Date().toISOString().slice(0, 10)}.pdf`);
}
