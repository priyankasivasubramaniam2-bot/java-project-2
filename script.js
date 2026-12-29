"use strict";

const STORAGE = {
  profile: "inv:profile",
  clients: "inv:clients",
  invoices: "inv:invoices"
};

const STATE_NAMES = {
  "01":"Jammu and Kashmir","02":"Himachal Pradesh","03":"Punjab","04":"Chandigarh",
  "05":"Uttarakhand","06":"Haryana","07":"Delhi","08":"Rajasthan","09":"Uttar Pradesh",
  "10":"Bihar","11":"Sikkim","12":"Arunachal Pradesh","13":"Nagaland","14":"Manipur",
  "15":"Mizoram","16":"Tripura","17":"Meghalaya","18":"Assam","19":"West Bengal",
  "20":"Jharkhand","21":"Odisha","22":"Chhattisgarh","23":"Madhya Pradesh",
  "24":"Gujarat","26":"Dadra and Nagar Haveli and Daman and Diu","27":"Maharashtra",
  "29":"Karnataka","30":"Goa","31":"Lakshadweep","32":"Kerala","33":"Tamil Nadu",
  "34":"Puducherry","35":"Andaman and Nicobar Islands","36":"Telangana","37":"Andhra Pradesh",
  "38":"Ladakh"
};

const $ = id => document.getElementById(id);
const money = paise => "₹" + (paise / 100).toLocaleString("en-IN", {
  minimumFractionDigits: 2, maximumFractionDigits: 2
});

function readStore(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch (error) { console.error("Could not read", key, error); return fallback; }
}
function writeStore(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch (error) { alert("Browser storage is full or unavailable. Export your data and try a smaller logo."); return false; }
}
function getProfile() {
  return readStore(STORAGE.profile, {
    name:"", gstin:"", address:"", stateCode:"", logo:"",
    bank:{name:"",account:"",ifsc:"",upi:""}, invoicePrefix:"INV", nextNumber:1
  });
}
function getInvoices() { return readStore(STORAGE.invoices, []); }
function getClients() { return readStore(STORAGE.clients, []); }
function gstinIsValid(value) {
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(value);
}
function stateFromGstin(value) {
  return gstinIsValid(value) ? value.substring(0,2) : "";
}
function financialYear(dateString) {
  const date = new Date(dateString + "T00:00:00");
  const year = date.getFullYear();
  const start = date.getMonth() >= 3 ? year : year - 1;
  return `${start}-${String(start + 1).slice(-2)}`;
}
function nextInvoiceNumber(profile, issueDate) {
  const sequence = String(profile.nextNumber || 1).padStart(4,"0");
  return `${profile.invoicePrefix || "INV"}/${financialYear(issueDate)}/${sequence}`;
}

// All monetary values returned by these functions are integer paise.
function lineTotals(item) {
  const ratePaise = Math.round(Number(item.rate || 0) * 100);
  const gross = Math.round(Number(item.qty || 0) * ratePaise);
  const disc = Math.round(gross * Number(item.discountPct || 0) / 100);
  const taxable = gross - disc;
  const tax = Math.round(taxable * Number(item.gstRate || 0) / 100);
  return { gross, disc, taxable, tax };
}
function invoiceTotals(invoice) {
  let taxable = 0, discount = 0, tax = 0;
  invoice.items.forEach(item => {
    const result = lineTotals(item);
    taxable += result.taxable;
    discount += result.disc;
    tax += result.tax;
  });
  const intra = invoice.supplyType === "intra";
  const cgst = intra ? Math.round(tax / 2) : 0;
  const sgst = intra ? tax - cgst : 0;
  const igst = intra ? 0 : tax;
  const raw = taxable + cgst + sgst + igst;
  const grandTotal = Math.round(raw / 100) * 100;
  return { taxable, discount, cgst, sgst, igst, roundOff: grandTotal - raw, grandTotal };
}

const ones = ["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine"];
const teens = ["Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"];
const tens = ["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];
function underThousand(n) {
  let words = "";
  if (n >= 100) { words += ones[Math.floor(n/100)] + " Hundred"; n %= 100; if (n) words += " "; }
  if (n >= 20) { words += tens[Math.floor(n/10)]; n %= 10; if (n) words += " " + ones[n]; }
  else if (n >= 10) words += teens[n-10];
  else if (n > 0) words += ones[n];
  return words;
}
function numberToIndianWords(amountPaise) {
  const rupees = Math.floor(Math.abs(amountPaise) / 100);
  if (rupees === 0) return "Rupees Zero Only";
  let n = rupees;
  const groups = [
    [Math.floor(n / 10000000), "Crore"], [Math.floor((n % 10000000) / 100000), "Lakh"],
    [Math.floor((n % 100000) / 1000), "Thousand"], [Math.floor((n % 1000) / 100), "Hundred"]
  ];
  const parts = [];
  groups.forEach(([value,label]) => { if (value) parts.push(underThousand(value) + " " + label); });
  const last = n % 100;
  if (last) parts.push(underThousand(last));
  return "Rupees " + parts.join(" ") + " Only";
}

function addItemRow(item = {}) {
  const row = document.createElement("tr");
  row.innerHTML = `
    <td><input class="desc-input" data-field="desc" aria-label="Description" placeholder="Item description" value="${escapeHtml(item.desc || "")}"></td>
    <td><input data-field="hsn" aria-label="HSN/SAC" value="${escapeHtml(item.hsn || "")}" placeholder="HSN"></td>
    <td><input data-field="qty" aria-label="Quantity" type="number" min="0.001" step="0.001" value="${item.qty ?? 1}"></td>
    <td><input data-field="unit" aria-label="Unit" value="${escapeHtml(item.unit || "Nos")}"></td>
    <td><input data-field="rate" aria-label="Rate in rupees" type="number" min="0" step="0.01" value="${item.rate ?? 0}"></td>
    <td><input data-field="discountPct" aria-label="Discount percent" type="number" min="0" max="100" step="0.01" value="${item.discountPct ?? 0}"></td>
    <td><select data-field="gstRate" aria-label="GST rate">
      ${[0,5,12,18,28].map(rate => `<option value="${rate}" ${Number(item.gstRate ?? 18)===rate?"selected":""}>${rate}%</option>`).join("")}
    </select></td>
    <td><button type="button" class="remove-btn" aria-label="Remove item">×</button></td>`;
  row.querySelector(".remove-btn").addEventListener("click", () => {
    row.remove(); updatePreview();
  });
  row.querySelectorAll("input,select").forEach(input => input.addEventListener("input", updatePreview));
  $("itemRows").appendChild(row);
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[char]));
}
function collectItems() {
  return [...$("itemRows").querySelectorAll("tr")].map(row => {
    const item = {};
    row.querySelectorAll("[data-field]").forEach(input => item[input.dataset.field] = input.value);
    item.qty = Number(item.qty); item.rate = Number(item.rate);
    item.discountPct = Number(item.discountPct); item.gstRate = Number(item.gstRate);
    return item;
  });
}
function collectInvoice() {
  const profile = getProfile();
  const clientGstin = $("clientGstin").value.trim().toUpperCase();
  const clientState = $("clientStateCode").value.trim() || stateFromGstin(clientGstin);
  const items = collectItems();
  const supplyType = profile.stateCode && clientState && profile.stateCode === clientState ? "intra" : "inter";
  const invoice = {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    number: nextInvoiceNumber(profile, $("issueDate").value),
    client: {
      name:$("clientName").value.trim(), gstin:clientGstin,
      address:$("clientAddress").value.trim(), stateCode:clientState,
      email:$("clientEmail").value.trim()
    },
    businessSnapshot: profile,
    issueDate:$("issueDate").value, dueDate:$("dueDate").value,
    supplyType, items, notes:$("notes").value.trim(),
    status:"draft", totals:{}
  };
  invoice.totals = invoiceTotals(invoice);
  return invoice;
}
function validateInvoice(invoice) {
  if (!invoice.client.name) return "Client name is required.";
  if (!invoice.issueDate || !invoice.dueDate) return "Invoice date and due date are required.";
  if (invoice.dueDate < invoice.issueDate) return "Due date cannot be earlier than invoice date.";
  if (!invoice.items.length) return "Add at least one line item.";
  for (const item of invoice.items) {
    if (!item.desc.trim()) return "Every line item needs a description.";
    if (!(item.qty > 0)) return "Quantity must be greater than zero.";
    if (!(item.rate >= 0)) return "Rate cannot be negative.";
    if (!(item.discountPct >= 0 && item.discountPct <= 100)) return "Discount must be between 0 and 100%.";
  }
  const gstin = invoice.client.gstin;
  if (gstin && !gstinIsValid(gstin)) return "Client GSTIN format is not correct.";
  return "";
}
function updatePreview() {
  const invoice = collectInvoice();
  const profile = invoice.businessSnapshot;
  const totals = invoice.totals;
  $("previewBusinessName").textContent = profile.name || "Your Business Name";
  $("previewBusinessAddress").textContent = profile.address || "";
  $("previewBusinessGstin").textContent = "GSTIN: " + (profile.gstin || "—");
  $("signatureName").textContent = profile.name || "Your Business";
  $("previewNumber").textContent = "Invoice: " + invoice.number;
  $("previewClient").textContent = invoice.client.name || "Client name";
  $("previewClientAddress").textContent = invoice.client.address;
  $("previewClientGstin").textContent = invoice.client.gstin ? "GSTIN: " + invoice.client.gstin : "";
  $("previewIssueDate").textContent = invoice.issueDate || "—";
  $("previewDueDate").textContent = invoice.dueDate || "—";
  $("previewSupply").textContent = invoice.supplyType === "intra" ? "Intra-state" : "Inter-state";
  $("previewNotes").textContent = invoice.notes || profile.terms || "—";
  const bank = profile.bank || {};
  $("previewBank").textContent = [bank.name, bank.account && "A/c: " + bank.account, bank.ifsc && "IFSC: " + bank.ifsc, bank.upi && "UPI: " + bank.upi].filter(Boolean).join(" | ") || "—";
  const logo = $("previewLogo");
  if (profile.logo) { logo.src = profile.logo; logo.hidden = false; } else { logo.hidden = true; }
  $("previewItems").innerHTML = invoice.items.map((item,index) => {
    const t = lineTotals(item);
    const lineTotal = t.taxable + t.tax;
    return `<tr><td>${index+1}</td><td>${escapeHtml(item.desc)}</td><td>${escapeHtml(item.hsn)}</td>
      <td>${item.qty}</td><td>${money(Math.round(item.rate*100))}</td>
      <td>${money(t.disc)}</td><td>${money(t.taxable)}</td><td>${item.gstRate}%</td>
      <td>${money(t.tax)}</td><td>${money(lineTotal)}</td></tr>`;
  }).join("");
  $("taxableTotal").textContent = money(totals.taxable);
  $("discountTotal").textContent = money(totals.discount);
  $("cgstTotal").textContent = money(totals.cgst);
  $("sgstTotal").textContent = money(totals.sgst);
  $("igstTotal").textContent = money(totals.igst);
  $("roundOffTotal").textContent = money(totals.roundOff);
  $("grandTotal").textContent = money(totals.grandTotal);
  $("amountWords").textContent = numberToIndianWords(totals.grandTotal);
  const intra = invoice.supplyType === "intra";
  $("cgstRow").hidden = !intra; $("sgstRow").hidden = !intra; $("igstRow").hidden = intra;
}
function setTodayDefaults() {
  const today = new Date().toISOString().slice(0,10);
  $("issueDate").value = today;
  const due = new Date(); due.setDate(due.getDate()+14);
  $("dueDate").value = due.toISOString().slice(0,10);
}
function resetEditor() {
  $("invoiceForm").reset(); $("itemRows").innerHTML = "";
  setTodayDefaults(); addItemRow(); updatePreview(); $("formMessage").textContent = "";
}
function saveInvoice(invoice) {
  const invoices = getInvoices();
  const profile = getProfile();
  // Number is checked against stored invoices before saving.
  while (invoices.some(old => old.number === invoice.number)) {
    profile.nextNumber = (profile.nextNumber || 1) + 1;
    invoice.number = nextInvoiceNumber(profile, invoice.issueDate);
  }
  profile.nextNumber = (profile.nextNumber || 1) + 1;
  if (!writeStore(STORAGE.profile, profile)) return;
  invoices.push(invoice);
  if (!writeStore(STORAGE.invoices, invoices)) return;
  const clients = getClients();
  if (!clients.some(c => c.gstin && c.gstin === invoice.client.gstin && c.name === invoice.client.name)) {
    clients.push({id:invoice.id,...invoice.client});
    writeStore(STORAGE.clients, clients);
  }
  $("formMessage").textContent = `Saved ${invoice.number}`;
  renderHistory(); renderDashboard();
}
function loadProfileForm() {
  const p = getProfile();
  $("businessName").value=p.name || ""; $("businessGstin").value=p.gstin || "";
  $("businessAddress").value=p.address || ""; $("businessStateCode").value=p.stateCode || "";
  $("bankName").value=p.bank?.name || ""; $("bankAccount").value=p.bank?.account || "";
  $("bankIfsc").value=p.bank?.ifsc || ""; $("bankUpi").value=p.bank?.upi || "";
  $("invoicePrefix").value=p.invoicePrefix || "INV";
}
function renderHistory() {
  const invoices = getInvoices();
  $("historyRows").innerHTML = invoices.slice().reverse().map(invoice => `
    <tr><td>${escapeHtml(invoice.number)}</td><td>${escapeHtml(invoice.client.name)}</td>
    <td>${invoice.issueDate}</td><td>${money(invoice.totals.grandTotal)}</td>
    <td><select data-status="${invoice.id}" aria-label="Invoice status">
      ${["draft","sent","paid"].map(s=>`<option ${invoice.status===s?"selected":""}>${s}</option>`).join("")}
    </select></td><td>
      <button class="secondary" data-load="${invoice.id}">Open</button>
      <button class="secondary" data-duplicate="${invoice.id}">Duplicate</button>
      <button class="remove-btn" data-delete="${invoice.id}">Delete</button>
    </td></tr>`).join("") || `<tr><td colspan="6">No invoices saved yet.</td></tr>`;
}
function renderDashboard() {
  const invoices = getInvoices();
  const now = new Date();
  const month = now.toISOString().slice(0,7);
  const monthTotal = invoices.filter(i=>i.issueDate.startsWith(month)).reduce((s,i)=>s+i.totals.grandTotal,0);
  const unpaid = invoices.filter(i=>i.status!=="paid").reduce((s,i)=>s+i.totals.grandTotal,0);
  const overdue = invoices.filter(i=>i.status!=="paid" && i.dueDate < now.toISOString().slice(0,10)).length;
  $("monthTotal").textContent=money(monthTotal); $("unpaidTotal").textContent=money(unpaid);
  $("overdueCount").textContent=String(overdue);
}
function loadInvoiceToEditor(invoice) {
  resetEditor();
  $("clientName").value=invoice.client.name; $("clientGstin").value=invoice.client.gstin || "";
  $("clientAddress").value=invoice.client.address || ""; $("clientStateCode").value=invoice.client.stateCode || "";
  $("clientEmail").value=invoice.client.email || ""; $("issueDate").value=invoice.issueDate;
  $("dueDate").value=invoice.dueDate; $("notes").value=invoice.notes || "";
  $("itemRows").innerHTML=""; invoice.items.forEach(addItemRow); updatePreview();
  showView("editor");
}
function showView(name) {
  document.querySelectorAll(".view").forEach(v=>v.classList.add("hidden"));
  $(name+"View").classList.remove("hidden");
  document.querySelectorAll(".nav-btn").forEach(b=>b.classList.toggle("active",b.dataset.view===name));
  $("dashboard").classList.toggle("hidden",name!=="editor");
}
function exportJson() {
  const data = {profile:getProfile(), clients:getClients(), invoices:getInvoices()};
  const blob = new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
  const url = URL.createObjectURL(blob);
  const a=document.createElement("a"); a.href=url; a.download="gst-invoice-backup.json"; a.click();
  URL.revokeObjectURL(url);
}

$("addItemBtn").addEventListener("click",()=>{addItemRow();updatePreview();});
$("newInvoiceBtn").addEventListener("click",resetEditor);
$("previewBtn").addEventListener("click",updatePreview);
$("printBtn").addEventListener("click",()=>{updatePreview();window.print();});
$("invoiceForm").addEventListener("submit",event=>{
  event.preventDefault(); const invoice=collectInvoice(); const error=validateInvoice(invoice);
  if(error){$("formMessage").textContent=error;return;} saveInvoice(invoice);
});
$("clientGstin").addEventListener("input",()=>{
  const value=$("clientGstin").value.trim().toUpperCase();
  $("clientGstin").value=value;
  if(value.length===15 && gstinIsValid(value)){
    $("clientStateCode").value=stateFromGstin(value);
    $("gstinMessage").textContent="Format looks correct. State code: "+stateFromGstin(value)+" ("+(STATE_NAMES[stateFromGstin(value)]||"Unknown state code") + ").";
  } else $("gstinMessage").textContent=value ? "GSTIN format not yet complete or incorrect." : "Optional. Format check only.";
  updatePreview();
});
$("clientStateCode").addEventListener("input",updatePreview);
$("invoiceForm").addEventListener("input",event=>{if(event.target.id!=="clientGstin")updatePreview();});
$("profileForm").addEventListener("submit",event=>{
  event.preventDefault();
  const old=getProfile();
  const profile={
    ...old, name:$("businessName").value.trim(), gstin:$("businessGstin").value.trim().toUpperCase(),
    address:$("businessAddress").value.trim(), stateCode:$("businessStateCode").value.trim(),
    bank:{name:$("bankName").value.trim(),account:$("bankAccount").value.trim(),ifsc:$("bankIfsc").value.trim(),upi:$("bankUpi").value.trim()},
    invoicePrefix:$("invoicePrefix").value.trim() || "INV"
  };
  if(profile.gstin && !gstinIsValid(profile.gstin)){ $("profileMessage").textContent="Business GSTIN format is incorrect."; return; }
  if(!writeStore(STORAGE.profile,profile))return;
  $("profileMessage").textContent="Business profile saved.";
  updatePreview(); renderDashboard();
});
$("businessLogo").addEventListener("change",event=>{
  const file=event.target.files[0]; if(!file)return;
  if(!file.type.startsWith("image/")){alert("Please choose an image file.");return;}
  if(file.size>500*1024 && !confirm("This logo is larger than 500 KB and may use significant browser storage. Continue?"))return;
  const reader=new FileReader();
  reader.onload=()=>{
    const profile=getProfile(); profile.logo=reader.result;
    if(writeStore(STORAGE.profile,profile)){ $("profileMessage").textContent="Logo saved."; updatePreview(); }
  };
  reader.onerror=()=>alert("Could not read the selected logo.");
  reader.readAsDataURL(file);
});
$("historyRows").addEventListener("change",event=>{
  const id=event.target.dataset.status; if(!id)return;
  const invoices=getInvoices(); const invoice=invoices.find(i=>i.id===id);
  if(invoice){invoice.status=event.target.value; if(writeStore(STORAGE.invoices,invoices)){renderDashboard();}}
});
$("historyRows").addEventListener("click",event=>{
  const id=event.target.dataset.load || event.target.dataset.duplicate || event.target.dataset.delete;
  if(!id)return;
  const invoices=getInvoices(); const invoice=invoices.find(i=>i.id===id);
  if(event.target.dataset.load){loadInvoiceToEditor(invoice);}
  if(event.target.dataset.duplicate){
    const copy=JSON.parse(JSON.stringify(invoice)); copy.id=crypto.randomUUID?crypto.randomUUID():String(Date.now());
    copy.status="draft"; copy.number=nextInvoiceNumber(getProfile(),copy.issueDate);
    const profile=getProfile(); profile.nextNumber=(profile.nextNumber||1)+1;
    const all=getInvoices(); while(all.some(i=>i.number===copy.number)){copy.number=nextInvoiceNumber(profile,copy.issueDate);profile.nextNumber++;}
    all.push(copy); writeStore(STORAGE.profile,profile); writeStore(STORAGE.invoices,all); renderHistory();renderDashboard();
  }
  if(event.target.dataset.delete && confirm("Delete this invoice?")){
    writeStore(STORAGE.invoices,invoices.filter(i=>i.id!==id));renderHistory();renderDashboard();
  }
});
$("exportBtn").addEventListener("click",exportJson);
document.querySelectorAll(".nav-btn").forEach(button=>button.addEventListener("click",()=>showView(button.dataset.view)));

loadProfileForm(); resetEditor(); renderHistory(); renderDashboard(); updatePreview();