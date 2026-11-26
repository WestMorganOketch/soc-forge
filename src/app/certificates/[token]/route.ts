import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const verificationSchema = z.array(z.object({
  path_title: z.string(),
  username: z.string(),
  issued_at: z.string(),
}));

function pdfText(value: string) {
  return value.normalize("NFKD").replace(/[^\x20-\x7e]/g, "?").replace(/\s+/g, " ").trim().slice(0, 100);
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  if (!z.string().uuid().safeParse(token).success) {
    return Response.json({ error: "Certificate not found." }, { status: 404 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("verify_certificate", { token });
  if (error) throw new Error(`Could not verify certificate: ${error.message}`);
  const [certificate] = verificationSchema.parse(data);
  if (!certificate) return Response.json({ error: "Certificate not found." }, { status: 404 });

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl) throw new Error("NEXT_PUBLIC_SITE_URL must be configured to generate certificates.");
  const verifyUrl = new URL(`/verify/${token}`, siteUrl).toString();
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([842, 595]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const qrData = await QRCode.toDataURL(verifyUrl, { errorCorrectionLevel: "M", margin: 1, width: 220 });
  const qrImage = await pdf.embedPng(Buffer.from(qrData.split(",")[1], "base64"));
  const center = (text: string, font: typeof regular, size: number) =>
    (842 - font.widthOfTextAtSize(text, size)) / 2;

  page.drawRectangle({ x: 24, y: 24, width: 794, height: 547, borderColor: rgb(0.11, 0.72, 0.57), borderWidth: 2 });
  page.drawText("SOC FORGE · SEVENWEST", { x: center("SOC FORGE · SEVENWEST", bold, 15), y: 510, size: 15, font: bold, color: rgb(0.08, 0.56, 0.43) });
  page.drawText("CERTIFICATE OF COMPLETION", { x: center("CERTIFICATE OF COMPLETION", bold, 26), y: 435, size: 26, font: bold, color: rgb(0.08, 0.12, 0.16) });
  page.drawText("This certifies that", { x: center("This certifies that", regular, 15), y: 375, size: 15, font: regular, color: rgb(0.3, 0.34, 0.38) });
  const username = pdfText(certificate.username);
  page.drawText(username, { x: center(username, bold, 25), y: 328, size: 25, font: bold, color: rgb(0.08, 0.12, 0.16) });
  page.drawText("has completed", { x: center("has completed", regular, 15), y: 292, size: 15, font: regular, color: rgb(0.3, 0.34, 0.38) });
  const pathTitle = pdfText(certificate.path_title);
  page.drawText(pathTitle, { x: center(pathTitle, bold, 20), y: 250, size: 20, font: bold, color: rgb(0.08, 0.56, 0.43) });
  const issued = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" }).format(new Date(certificate.issued_at));
  page.drawText(`Issued ${issued} · Verification token ${token}`, { x: center(`Issued ${issued} · Verification token ${token}`, regular, 10), y: 78, size: 10, font: regular, color: rgb(0.35, 0.38, 0.4) });
  page.drawImage(qrImage, { x: 366, y: 100, width: 110, height: 110 });

  const bytes = await pdf.save();
  const body = new Uint8Array(bytes.byteLength);
  body.set(bytes);
  return new Response(body.buffer, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="soc-forge-certificate-${token}.pdf"`,
      "Cache-Control": "public, max-age=3600, immutable",
    },
  });
}
