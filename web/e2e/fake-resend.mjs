import { createServer } from "node:http";

// Stands in for Resend: keeps what the API sends, so a test can open the links.
const emails = [];

createServer((req, res) => {
  if (req.method !== "POST") return res.end(JSON.stringify(emails));
  let body = "";
  req.on("data", (chunk) => (body += chunk));
  req.on("end", () => {
    emails.push(JSON.parse(body));
    res.end("{}");
  });
}).listen(process.env.PORT);
