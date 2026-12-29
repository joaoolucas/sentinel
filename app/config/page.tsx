import type { Metadata } from "next";
import { ConfigChecker } from "@/components/config-checker";

export const metadata: Metadata = {
  title: "Check an MCP config",
  description: "Paste an MCP configuration to find keys in plain text, unpinned packages and tools that run without asking.",
};

export default function ConfigPage() {
  return (
    <div className="page flush-end">
      <div className="page-head">
        <h1>Check an MCP config</h1>
        <p className="lead">The check runs in your browser as you type. Nothing is sent or stored.</p>
      </div>
      <ConfigChecker />
    </div>
  );
}
