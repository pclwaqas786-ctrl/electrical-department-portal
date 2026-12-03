# SOPs — source note (3 Dec 2026)

The old Google Site's SOPs page (https://sites.google.com/view/electricaldepartmentportal/sops)
is NOT empty — it holds 15 SOPs as one tall document image each, in a carousel.
That carousel is why the old page is slow: the first image alone takes 10–15s.

The 15 images were downloaded from the old page and are now hosted in this repo
(`sops/` = full images, `sops/thumbs/` = 360px lazy-loaded thumbnails). The portal's
SOPs page (`#/sops`) shows them as a searchable card grid; tap a card to read the
full SOP in a lightbox. The page opens fast because only thumbnails load, and only
the ones on screen (loading="lazy").

WARNING: do NOT hotlink the old page's image URLs. Google Sites rotates those
`sitesv-images-rt` tokens on every page load — a URL extracted at 09:38 had already
expired for 9 of 15 images by 09:41 (HTTP 403). The files in `sops/` are the only
stable copy. If an SOP is ever re-issued, re-download it from the old page the same
way (fetch the page HTML, take the carousel background-image URLs, download at once)
and replace the file here.

The 15 SOPs, in carousel order (titles as printed on the documents):
1.  SOP FOR PREVENTING TORCH CUTTING / WELDING IN FRONT OF HMDs & LOOPSCANNERS — 01-torch-cutting-hmd.jpg
2.  SOP FOR STAND WITHDRAWL — 02-stand-withdrawl.jpg
3.  SOP FOR STAND INSERTION — 03-stand-insertion.jpg
4.  SOP BEFORE STARTING RHF — 04-before-starting-rhf.jpg
5.  SOP FOR PQS PUMPS — 05-pqs-pumps.jpg (heading says PQS; body also says PQS)
6.  SOP FOR Heat Gap — 06-heat-gap.jpg
7.  SOP FOR ET IH — 07-et-ih.jpg
8.  SOP FOR Elind IH — 08-elind-ih.jpg
9.  SOP FOR BOLONG BINDING MACHINE WIRE FEEDING — 09-bolong-binding.jpg
10. SOP FOR WELDING NEAR SENSTIVE ELECTRONIC EQUIPMENT — 10-welding-sensitive-equipment.jpg (spelling as printed)
11. SOP FOR STAFF SAFETY — 11-staff-safety.jpg
12. SOP FOR Resuming the Supply — 12-resuming-supply.jpg
13. SOP FOR MILL PULPITS — 13-mill-pulpits.jpg
14. SOP FOR CRANES MAINTANANCE — 14-cranes-maintenance.jpg (spelling as printed)
15. SOP FOR Breakdown — 15-breakdown.jpg

Each SOP is a one-page Naveena Steel Rolling Mill document with sections
1. PURPOSE, 2. RESPONSIBILITY, 3. SCOPE, 4. PROCEDURE, 5. RESULTS.
(The Drive also holds one SOP PDF: "SOP for welding near sensitive electronic
components.pdf" (2021) — that is the same document as #10, not a 16th SOP.)
