import { API_URL, withToken } from "@/lib/api/config";

interface PdfReaderProps {
  name: string;
}

export default function PdfReader({ name }: PdfReaderProps) {
  const pdfUrl = withToken(`${API_URL}/api/pdfs/${encodeURIComponent(name)}/file`);

  return <iframe src={pdfUrl} className="h-full w-full border-0" title={`${name}.pdf`} />;
}
