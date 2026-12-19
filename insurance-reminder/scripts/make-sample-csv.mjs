// Generates a realistic test CSV: node scripts/make-sample-csv.mjs 200000
import fs from "node:fs";
const n = Number(process.argv[2] || 200000);
const states = ["MH", "DL", "KA", "TN", "GJ", "RJ", "UP", "HR", "PB", "WB"];
const names = ["Rahul Sharma", "Priya Patel", "Amit Kumar", "Sneha Iyer", "Vikram Singh", "Anjali Gupta", "Rohan Mehta", "Kavya Nair"];
const insurers = ["ICICI Lombard", "HDFC Ergo", "Bajaj Allianz", "Tata AIG", "New India Assurance"];
const out = fs.createWriteStream(`sample-${n}.csv`);
out.write("Vehicle No,Owner Name,Mobile,Insurance Company,Policy No,Policy Expiry\n");
const today = Date.now();
for (let i = 0; i < n; i++) {
  const st = states[i % states.length];
  const reg = `${st}${String((i % 50) + 1).padStart(2, "0")}${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + ((i >> 5) % 26))}${String(i % 10000).padStart(4, "0")}`;
  const days = Math.floor(Math.random() * 420) - 60; // -60 .. +360
  const d = new Date(today + days * 86400000);
  const date = `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`;
  const phone = `9${String(100000000 + Math.floor(Math.random() * 899999999))}`;
  out.write(`${reg},${names[i % names.length]},${phone},${insurers[i % insurers.length]},POL${100000 + i},${date}\n`);
}
out.end(() => console.log(`wrote sample-${n}.csv`));
