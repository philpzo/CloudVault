import {
  FileArchive,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
} from "lucide-react";
import type { FileRecordItem } from "@/types/api";

interface FileTypeIconProps {
  extension: string;
  category: FileRecordItem["category"];
  className?: string;
}

export function FileTypeIcon({
  extension,
  category,
  className = "h-5 w-5",
}: FileTypeIconProps) {
  const ext = extension.toLowerCase();

  if (ext === ".pdf") {
    return <FileText className={`${className} text-red-600`} />;
  }
  if (ext === ".csv" || ext === ".xlsx") {
    return <FileSpreadsheet className={`${className} text-emerald-600`} />;
  }
  if (category === "images") {
    return <FileImage className={`${className} text-electric-600`} />;
  }
  if (category === "archives") {
    return <FileArchive className={`${className} text-indigo-600`} />;
  }
  if (category === "code" || ext === ".json") {
    return <FileCode2 className={`${className} text-navy-800 dark:text-slate-200`} />;
  }
  return <FileText className={`${className} text-electric-600`} />;
}
