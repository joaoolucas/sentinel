import { ScanForm } from "@/components/scan-form";

export default function NotFound() {
  return (
    <div className="page">
      <div className="failed">
        <h1>This page does not exist</h1>
        <p className="lead">To see a report, enter the address of a public GitHub repository.</p>
        <ScanForm />
      </div>
    </div>
  );
}
