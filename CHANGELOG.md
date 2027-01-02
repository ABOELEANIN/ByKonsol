# Changelog

All notable changes to the ByKonsol app. Versions follow [Semantic Versioning 2.0](https://semver.org/);
sections are made with `node scripts/changelog.mjs` (see CONTRIBUTING.md).

## Unreleased

### Features

- One ACID can count for all shippers of a foreign inbound (FIN) shipment when the mode is OCNS, there is one consignee and all shippers are in the same country of origin. The Logistics team chooses it in STEP 4, THE JOURNEY; in every other case each shipper needs its own. The page where a shipment is created says which applies.
- The sign of an organization on the mainland is (MNLD) instead of (MNL), behind its name on every page and on My MAP.
- The number of a shipment starts with the operating regime when the trade name starts with it, such as MNLD-FIN-OFCL-0083. The numbers of existing shipments say the new codes of the modes of transport.
- The modes of transport have new codes: OFCL, OLCL and OCNS by sea, FEXP by express, IFTL, IGRP and ILTL by road abroad, DOMT and DEXP on the mainland. Air freight is two modes: APAX on passenger aircraft, by weight, and ACAO on cargo aircraft only, with unit load devices. Their four groups are OFRT, AFRT, IRFT and DRFT.
- Air freight on passenger aircraft (APAX) and on cargo aircraft only (ACAO) have their own icons, wherever a mode of transport is shown with its picture.
- SHIPMENTS has a second row of buttons, MOT, beside FLOW: the shipments of one mode of transport, such as OFCL, APAX or DOMT, in every status tab, with the numbers on the tabs. Both rows work together. 0_ORDERS has no MOT row, because an order gets its mode of transport later.
- The side menu no longer has IMPORT LOGISTICS, EXPORT LOGISTICS and MAINLAND LOGISTICS. Their lines opened SHIPMENTS on one flow, which the FLOW buttons of that page do.
- The operating regimes have SCZN, Suez Canal Economic Zone, beside SPZN for the other special economic zones. It has the same rules as an economic zone.
- The operating regime GEN is removed. A company on the mainland has MNLD, now called Mainland instead of Mainland Investment, and organizations with GEN were moved to it.
- My MAP draws every vehicle of a shipment by its VARIANT CODE and with its number of axles: at the border, on the road, at warehouses and factories and on the pin. A shipment on a rigid truck no longer shows as a trailer, and one with several vehicles shows all of them. The status of a truck or flight that is being loaded is Loading, not Loading at port.
- Every container and unit load device (ULD) of a shipment stands in the close-up, also where a port is full: the rows come closer together and containers stand on each other. Each has its number written on it, a ULD also its weight. A click on one opens its number, weight and its own timers of storage and demurrage at the side.
- In the close-up every truck of a shipment has a label with its truck number, VARIANT CODE, cargo weight, driver and mobile number, and its own part of the cargo. A click on a truck opens its details at the side, which say what is not entered yet.
- ALL SETTINGS has MY ACCOUNT SETTINGS in place of ACCOUNT SETTINGS. TIME ZONE, APPEARANCE, USER MODULE and DOCUMENT SETTINGS stand in it, and each person ticks which of them to see.
- The page DOCUMENT SETTINGS is no longer in the side menu. OPEN DOCUMENT SETTINGS in its card on ALL SETTINGS opens it, and the page has a link back.
- On ALL SETTINGS one card takes a whole row, and the settings nested in a card stand two in a row, or one on a phone.
- ALL SETTINGS has one card MODULE SETTINGS in place of a card for each group of modules. The groups logistics, customs, compliance and finance open in it, each with the switches of its modules.
- ALL SETTINGS has one card COMMUNICATION SETTINGS in place of MAIL. The settings of e-mail, WhatsApp and WeCom stand in it, and each shows only while its channel is switched on there.
- ALL SETTINGS has one card ENTRY SETTINGS with a group for sales orders, purchase orders, locations & sites, bills of material, external organizations, exchange rates and goods & services. Sales orders and purchase orders are saved on their own.
- The Portal Super Admin is exempt from the sign-in limits: phones per user, browsers per user and minutes without activity. Everybody else keeps them, and the settings card says so.
- A load shows the weight and the volume of the goods beside what the chosen vehicles or containers carry, and how many the goods need by weight and by volume. It is advice: the Logistics team decides how many to request, and nothing is refused. It says so when a payload, a volume or the size of a request is missing.
- Every container and ULD has its own icon and 3D model, in ICON LIBRARY and APP GRAPHICS SETTINGS by class and family. The close-up of My MAP shows each container as it is, and airfreight in its ULDs.
- Containers and unit load devices (ULD) are chosen from Master Data by their VARIANT CODE, in the same window as the vehicles: 36 containers such as CNDYGP-40HC for FCL and CNS, in place of 20GP, 40HC and the others, and 41 ULDs such as ULCAKE-LDQA for air freight. Each ULD has its own line with its number in the booking, and a quote can have a price for each ULD. Containers of 10, 30 and 53 ft have no standard tariff yet, and the card of the port days says so.
- The compliance modules (IDA, ICA, QIZ, COO) and the finance modules (LCM, EDF) work without Customs. They need the four logistics modules only. Without Customs, Logistics types the number, the exchange rate, the HS codes and the values of a released export on its shipment, imports count from their GRN, and the customs duty is entered as a cost.
- Every truck of a booking can have its cargo weight in kg, in STEP 4 THE JOURNEY and in the booking of the service provider. The form adds the trucks up and says when they differ from the weight of the shipment. It is advice, nothing is refused.
- The modules and the signed-in person are two blocks of the side menu that open and close with one click. Closed, each is one line: MODULES, and the name of the person. Both are closed at first, and the browser remembers what you opened.
- The address of a page shows where it stands in the side menu, for example `/mycustoms/import-clearance/import-files`. When the Portal Super Admin moves a page or renames a group on MENU LAYOUT, the address changes with it, for everybody and at once. Old addresses are not kept: a saved bookmark has to be saved again.
- Each of the 254 vehicles has its own icon, picture on My MAP and 3D model. ICON LIBRARY and APP GRAPHICS SETTINGS show them by class and family, each with its code and description.
- Vehicles are chosen from one list of 2,216 pickup trucks, cargo vans, rigid trucks and trailers by their VARIANT CODE, such as PUEGDB-SC42 or TRGCDV-AX03, in place of TMN, DBB, JMB, JMC, TRO and TRC. A window searches them by class, family, code or name, and a load says when the payload of a vehicle is missing. Master Data has the lists VEHICLE FAMILY and VEHICLE.
- One invoice or claim request of a service provider is for one shipment. The provider chooses the shipment after the customer, and only its services or payment receipts are offered. A paper can hold many of them, and a shipment can have several papers. Papers that covered two shipments were divided; the first shipment kept the number.
- A purchase order has BILLED BY and a sales order has BILL TO, for an organization that sends or gets the commercial invoice without being the shipper or the consignee. It can be in any country. The shipment shows it, a new commercial invoice proposes it, and the packing list and transport document keep the real shipper and consignee. The Excel form, reports, the AI reading and the ERP connection carry it too.
- ICON LIBRARY shows its icons in groups that open and close. The new page APP GRAPHICS SETTINGS does the same for the pictures of My MAP, the 3D models, the logos and the flags. The Portal Super Admin can replace each picture of My MAP there.
- On My MAP, Load type and Equipment are lists with the picture, the code and the name of each line. The module narrows the load types, and the load type narrows the equipment.
- The modules stand in four groups everywhere: LOGISTICS MODULES (LOG), CUSTOMS MODULES (CST), COMPLIANCE MODULES (CMP) with IDA, ICA, QIZ and COO, and FINANCE MODULES (FNC) with LCM and EDF. The red badge of each group opens its page, and ALL SETTINGS has a card for each group instead of COMPLIANCE SETTINGS.
- An organization that works with the app shows (MNL), (FZN) or (EZN) behind its own name on every page and on My MAP, from its operating regime in COMPANY PROFILE.
- An own logistics status that the Portal Super Admin added shows on My MAP too, in the lists and on the card of the shipment, with the status of the app below it.
- An organization without Customs brings the goods of an unloaded foreign inbound shipment into stock on the page WAREHOUSE, with the GRN and lot numbers.
- A return has MONEY OF THE RETURN: what the goods are worth at the prices of the first order, the credit or debit notes, and when each was paid or set off against another invoice. OPEN STEPS reminds of a missing or open note.
- COMPLIANCE & DISPUTES keeps the mandate of each customs broker with its first and last day. The app reminds before it ends, names a broker that works without one, and shows the mandate on the shipment.
- MATERIAL TRACE shows what the warehouse did with a lot: loaded, put aside, usable again, thrown away and corrected.
- A support programme can ask for a local share of the goods. EXPECTED SUPPORT works the share out from the lots of each export, and a claim is not sent when it is too low.
- COMPANY PROFILE has a first and a last day for each trade capacity. New shipments are offered only the capacities that count today.
- The Portal Super Admin adds and removes ports of the new export system on CUSTOMS OFFICES, and changes the last days of GOEIC and NTRA on GOEIC AND NTRA.
- The yearly report lists goods of a bonded warehouse as goods under customs.
- Customs brokers have a score in percent: half for a release within three days of lodging, a quarter for declarations without a correction and a quarter for declarations without a penalty. CONTROL TOWER shows it for all brokers together, and the report Performance of customs brokers for each of them.
- Customs finance, compliance and disputes, customs reconciliation, and the menu areas MYCOMPLIANCE and MYFINANCES have pictures of their own.
- The side menu has five areas: SHARED DATA, MYLOGISTICS, MYCUSTOMS, MYCOMPLIANCE and MYFINANCES, each with its groups inside. Import and export have lines of their own for shipments, customs files and declarations, and temporary admission, drawback, machinery, refused goods and export support open from their own line. A module that is off takes its lines away. OPEN STEPS also reminds of paying an assessment, of using a new invoice in the customs value and of entering the costs of a released import.
- CONTROL TOWER opens with KEY FIGURES, eighteen figures of customs for a period you choose, and CUSTOMS REPORTS is a new page with twenty-two reports as PDF and Excel. Last days are told 90, 60, 30, 15, 7 and 1 days before, each period with its name, and every week again while a last day has passed.
- CUSTOMS FINANCE is a new page under MYFINANCES. For every import declaration it shows what the app estimated, what the broker worked out, what customs assessed and what was paid, side by side, with the suspended amount, the amount to get back and the variance. Each payment to customs has its own receipt. The customs value is built line by line with its method, additions, deductions and papers. Anti-dumping and safeguard duty are taxes of their own. Decisions about HS codes, versions of the tariff and every version of a declaration are kept. On LANDED COST a cost can be divided over one declaration or one invoice, and the usual kinds of cost can be added with one button.
- COMPLIANCE & DISPUTES is a new page. It shows sixteen kinds of open points with customs in one list, and each opens the page that settles it. Each dispute with customs has a case file with its number, both positions, the legal basis, the disputed and the final amount, the last day to appeal and all steps. Findings, violations and corrective actions have a responsible person and a last day, and the app reminds of them.
- CUSTOMS RECONCILIATION is a new page. It shows eleven reconciliations beside each other, from temporary admission to production orders, with their status, the open quantity, the open amount and the next last day, and opens the page that does the work. The statement of the bank for a guarantee is entered there and compared with what the app shows.
- GOEIC AND NTRA is a new page under CUSTOMS MANAGEMENT. Each authority has a flow of its own for the goods it looks at, with its statuses, papers and last days. Customs cannot release more than every authority has cleared, goods under custody cannot be used, sold or moved before the result, and NTRA is asked only when the type approval and the import permit are there. IMEI numbers are checked and can be downloaded as a list. The HS codes of both authorities stand on the page for every kind of goods; where a rule means only some goods, the app asks.
- CLAIM REQUESTS. A service provider claims back the tariff charges it paid for its customer, each with the number and the file of its receipt and the amount by the tariff beside it. It is not an invoice: there is no price and no tax. Each job lists the charges to pay. A manager of the customer accepts or refuses line by line, and accepted charges go into the landed cost. The shipment shows who pays each tariff charge, and Logistics can change it; CargoX and ILAC of an import are paid by the supplier.
- OPEN STEPS, TARIFFS, the menu group SERVICE PROVIDERS and the settings cards TIME ZONE, DEMO ORGANIZATIONS and SHIPMENT STATUS have pictures of their own.
- Every external organization in another country shows (FRG) behind its name, and every logistics service provider shows (LSP). Both stand there when both fit. A provider in Egypt is asked on creation whether it is on the mainland, in a free zone or in an economic zone; each of its companies with its own tax ID is an external organization of its own.
- Free zones and economic zones each have their own page and their own records, in the menu group FREE & ECONOMIC ZONES. New on both pages: ENTRY PERMITS with the quantity that is used and left, APPROVALS of the zone authority, GOODS OUTSIDE for repair or processing with the day to be back, and FEES with the law they come from. A declaration is not sent when the licence does not name the goods and no approval is there, or when the entry permit has too little left. A transfer between two zones needs the approval of each zone in the customs file before its declaration.
- PROOF OF ORIGIN asks a person what the app cannot see: whether the goods are wholly obtained, the work done, more than simple steps, and direct transport. A certificate can say that another company wrote the invoice, that the goods were sold through a third country or that it was issued after the export, and the agreement says whether it accepts that. Checks by an authority are kept with their last day. The agreement between Egypt and the United Kingdom is new, and a rule can count only foreign material of the same chapter, heading or subheading.
- QUALIFIED ZONES is a page of its own, for any goods: eligible products, approved production addresses, the declaration of the manufacturer, the invoices between the factory and the importer, one list of what stands in the way, and periods by the value of the exports or by the cost of production.
- Exports and returned goods have pages of their own. PERMANENT EXPORTS shows when goods left and which temporary admission, drawback or export support waits for them. TEMPORARY EXPORTS shows what is abroad, until when, what came back and what was sold there. RE-EXPORTS and RE-IMPORTS name the earlier declaration and keep the proof that the goods are the same. Each has a switch in the settings; permanent exports are on as long as Customs is on.
- RETURN OF GOODS also works over the customs border and with free and economic zones. The return of an import is an FOU and the return of an export a FIN. Its customs file opens as a return and names the first declaration.
- Bonded warehouses and transits have a page of their own, each with its own switch in the settings. CUSTOMS BONDED WAREHOUSES lists public and private warehouses with licence and guarantee, where each lot lies, transfers with the paper of customs, and counts with the decision of customs about every difference. TRANSIT shows the two customs offices, the approved road, the expected arrival, and what was done about goods that are late. Machinery released temporarily keeps its purpose and the place that customs approved, and the app warns when it is elsewhere.
- Goods under temporary admission leave the open balance only after customs released them. GUARANTEES & CLAIMS has the tab TEMPORARY ADMISSION: each import line with its stock, what exports used, what was submitted to customs and what customs released; settlement applications with whole export declarations; and goods with a subcontractor, which stay in the customs balance. DRAWBACK ENTITLEMENTS starts with a statement of the drawback, from the duty paid to the money still to receive.
- Every export shows how its goods leave: permanent export, temporary export, re-export, export against temporary admission or drawback, export from a free zone or an economic zone. Logistics says on the page of a FOU why they leave when it is no normal sale: return to the supplier, repair, processing, samples, exhibition or goods of another maker. The customs file then offers only the routes that fit.
- The UCRD number has a status: requested, waits for an approval, issued or cancelled. The booking request carries the tax number of the exporter, and the app asks for a new request when one of the two numbers changes. At Ain Sokhna the customs file also asks for the empty container permit, the stowage list and number 46.
- No data is typed twice. Each item has a CUSTOMS PROFILE in GOODS & SERVICES with its HS code, origin, manufacturer, purpose and authorities; a manager approves it once and it fills every new declaration. The tab HS of a shipment shows the HS code of the company beside the one customs accepted, the difference in duty, and asks a manager whether to open a dispute. A submitted declaration changes only with a correction customs accepted; a draft follows its shipment, and Customs is told about a later change. A customs file shows its shipment under FROM THE SHIPMENT. A paper can get a newer version.
- The customs file opens with every FIN and FOU, and closes when the shipment is cancelled before anything was declared. Customs authorizes an import once before its booking is requested: AUTHORIZATION BY CUSTOMS on the tab BOOKING lists what is complete and what is missing. When Customs is absent, the Logistics Director or the Logistics Manager does it and says why. Another vendor, factory, HS code, quantity, value, ACID or permit ends it. The warehouse unloads an import after its release, and its goods are not counted twice. An export shows its trade agreement, the origin of its goods and the temporary admission and drawback goods it can settle. Customs and the warehouse are reminded of their next step; a person does each step.
- The OVERVIEW of a shipment shows its commercial, logistics, customs, regulatory, financial, delivery, customs liability and reconciliation status side by side. Each follows from what people record. The Portal Super Admin renames them and adds own ones in SHIPMENT STATUS SETTINGS.
- The tabs of a shipment show whether they are done, open or not needed and why, and each group counts its open tabs. PACKING LISTS keeps the content of each package and stops a list that holds more than the shipment. CUSTOMS DECLARATIONS shows how the customs value is built, with the method, the additions and the deductions, and whether it agrees with the declaration. REGULATORY APPROVALS has one line for each authority, CUSTOMS ASSESSMENT the inspections, the samples with the answer of the laboratory and the value customs accepted beside the declared one, CUSTOMS OBLIGATIONS the goods under customs control, everything that is stopped, and disputes with customs. Supplier and manufacturer, the licences of the company and accepted invoices of service providers are shown on their tabs.
- The page of a shipment has five groups with 22 tabs: OVERVIEW, GOODS AND PAPERS, TRANSPORT, CUSTOMS and COSTS. Logistics and Customs work on the same page. New there: the containers, the HS codes of order, invoice and declaration side by side, what Customs checked, permits, duty and taxes, obligations, costs and the activity history, each as a list to search and download. Each tab is read only when it is opened. Without Customs its group is gone.
- CUSTOMS FILES has the tab CUSTOMS PROFILE: who the company is, the customs procedures it is authorized for, its trade programmes, its registrations with the authorities with number, paper and last day, and its guarantees, deposits and credit facilities. OPEN STEPS reminds before the last day.
- The page of a FIN or FOU has the card CUSTOMS OPTIONS: which customs regimes the shipment can use, which need an approval and why, and which are not possible. The app proposes one, Logistics asks for one, and Customs confirms or changes it on the customs file.
- The 12 customs regimes stand in one list with their codes, FNL to RIM. An ICD offers the regimes of an import, an ECD those of an export. Each line of an ICD has its import purpose and its customs treatment with the proof; the app proposes both, a person confirms. DECLARATIONS can be filtered by regime, procedure, purpose and treatment.
- GUARANTEES & CLAIMS has the tab DRAWBACK ENTITLEMENTS: every paid drawback line with the duty paid, the part proven by exports, what is claimed, received and left, and the last day to export. OPEN STEPS reminds of entitlements that nobody opened yet.
- Every shipment has one customs file with a number, such as CST-00001, above its parts. The new part WHOLE FILE shows all declarations of the shipment, the goods that no declaration holds yet with the customs regime the app proposes, and the containers. A shipment is released when everything in it is released, and it stays on TO DECLARE until all its goods are declared. A declaration names its containers and says whether it was filed through Nafeza or by hand. A container leaves customs when everything declared for it is released, or with a paper of customs.
- CUSTOMS FILES has the tab CUSTOMS RULES. A rule says for which goods, purposes and regimes it counts, what it answers and on which law it stands. It counts only after the Customs Manager, the Logistics Director or the Logistics Manager approved it and its law is confirmed. Every customs file shows WHAT THE RULES SAY with one of eight answers and the reason, and a file that a rule prohibits is not made ready for customs.
- The page OPEN STEPS shows in one list what every team has to do now: goods to unload, load or receive, data that Customs sent back, tasks of the customs files, and last days within 30 days. A finished step leaves the list and stays under
  FINISHED for 90 days. The tab PERMITS keeps the permits and approvals of 17 authorities for goods of every industry, gives them to exact quantities of the goods of a shipment, and the app warns before a permit ends.
- A customs file has the part CHECKED BY CUSTOMS. The customs team confirms invoices, the packing list, transport documents, the ACID or UCRD number and HS codes, or sends them back with a reason that the shipment shows. A confirmed number or HS
  code is changed only by the customs team. In APPROVALS, tab WORK ROLES, a manager can leave declarations to the customs team. The shipping coordinator may enter costs of a shipment.
- NEW SHIPPING REQUEST has the tab RETURN OF GOODS: a customer returns goods with an LIN, and goods go back to a vendor with an LOU. The goods come from the first shipment, never more than it had, and the module of the return has to be switched on.
  The first shipment and its returns show each other in GOODS OF THE SHIPMENT.
- WAREHOUSE keeps the stock by lot. The goods of an unloaded LIN wait for their GRN number and lot numbers and are then in stock, and what is damaged stands in quarantine. Loading an LOU takes the goods out of the lots, the oldest first. The new tab
  STOCK shows every lot with its history, takes opening stock with its paper, and records quarantine and corrections. Goods whose duty is not paid wait until the customs team records the local sale.
- LOCAL CONTENT of the industrial development authority proposes its lines from the lots in stock, with the value and the proven origin of each material.
- The places of both sides decide the kind of shipment: with a zone or another country on one side it is a FIN or FOU, between two places on the mainland a LIN or LOU. A vendor or customer in Egypt says when it is added whether it is on
  the mainland, in a free zone or in an economic zone, and which one. A site can be in another area than its organization, and then a new shipping request asks for the site. A booking waits until both places are known.
- A customs file with a zone on one side has the part PERMIT OF THE ZONE, with the linked lists of the zone authorities. The declaration starts only after a valid permit is entered. Four routes are new for sellers and buyers in a zone.
- ACID NOT REQUIRED: for a purchase inside Egypt with a zone on one side, the Logistics Director, the Logistics Manager or a customs approver records the reason and the paper, and the booking asks for no ACID number.
- ALL SETTINGS has the card COMPANY PROFILE: main business, operating regime, legal structure, the capacities in which the organization imports and exports, and its importers and exporters registers. A new organization gives the first four when
  it registers, and the form proposes the capacities and the compliance modules that belong to such a company. A FIN or FOU carries one capacity, filled in when only one fits, and the customs file proposes the purpose that belongs to it.
  The app reminds of missing and expired register entries and blocks nothing. New organization types: MFT, AGR and CON. SVC is SRV.
- FIN, FOU, LIN and LOU work alone: the Logistics Manager switches each on and off on ALL SETTINGS, card LOGISTICS MODULES. Customs and every compliance module need all four, and the app offers to switch on what is missing. A module with
  open work stays on and shows that work. Without Customs, Logistics records the release with the reference and the paper of the customs broker in STEP 5. A company in Egypt gives its operating regime when it registers.
- Today, as a record has it, is the day in the country of the organization, on the pages and in the database. Between midnight and 02:00 in Cairo the database still had yesterday: a day typed as today was refused, and a hand-over of approvals that starts today did not count yet.
- Contracts and tariffs are two pages of their own: CONTRACTS for what was agreed with service providers, with service levels, and TARIFFS for what authorities, ports, terminals and carriers charge everybody. Both are in the side menu
  under CONTRACTS & TARIFFS. A row that was entered on the wrong page can be moved in its window.
- Every user sets a time zone of their own on ALL SETTINGS, card TIME ZONE SETTINGS. Without a choice it is the time zone of the country of the organization. Dates with an hour are shown and typed in that zone, also in the reports,
  which used the time of Cairo for everybody. A day without an hour is the same day everywhere, and free days, demurrage and storage do not change.
- The number the app gives a shipment at home (LIN, LOU) is called Local Consignment Number Document, LCND: NIL-LCN-0001 is NIL-LCND-0001 now, for new and existing shipments, in all 12 languages. SHIPMENTS finds
  a shipment by its numbers (LCND, UCRD, ACID), also when LCN is typed.
- A service provider finds its booking requests on SHIPMENTS, tab SHARED WITH US, where the page now starts for an organization without shipments of its own, and on the page of the shipment, with a button that opens the booking.
- A customs file shows on its tab AT CUSTOMS what the customs broker reported in its portal. The report changes nothing by itself: a person checks a line against its paper and writes it down with one button.
- Freight forwarders, mainland truckers and customs brokers have a portal of their own: the jobs that Portal Customers gave them, steps or trips with trucks and drivers, their costs, and their invoices with payments.
  The page of a shipment has the card SERVICE PROVIDERS, where the trucking and the customs clearance are given to one of them, and INVOICES OF SERVICE PROVIDERS is where their invoices are accepted or disputed.
- The Portal Super Admin can approve everything that waits for a second person, also the own work and during ACT AS. For everybody else another person still has to approve. The record shows who prepared and who approved.
- In the side menu, LOGISTICS MODULES and COMPLIANCE MODULES are bigger and bold, and their badges LOG and CST stand at the end of the line: right in English, left in Arabic. Both badges are red with a thick outline, also in SYSTEM SETTINGS.
- The page WAREHOUSE has its own picture, a warehouse, no longer the one of LIN. LOG, a container on a crane hook, and CUSTOMS FILES, a folder with the customs cap, and CUSTOMS OFFICES have their own too. So do FREIGHT FORWARDER, MAINLAND TRUCKER, CUSTOMS BROKER, INVOICES OF SERVICE PROVIDERS, BACKGROUND WORK, CHECK AGAINST THE BOOKS and CONNECTIONS.
- CUSTOMS FILES keeps the goods that stay under customs control: warehouse, temporary storage, duty-free shop, temporary export, transit and the other routes no module counts. A file has a tab GOODS with what it puts
  under control, what it takes over from an earlier file and every movement with its proof. The tab UNDER CUSTOMS CONTROL lists what is still open and the last day customs gave. Duty and taxes show "Pending
  verification": the app works out no amount and no period.
- For exports (FOU), the step in which customs clears the goods moved from STEP 4 to STEP 5. Customs gets the shipment before the goods go on board, and registration and release of the ECD set its customs days.
- CUSTOMS FILES is the start of customs and compliance. The end of STEP 4 of a FIN or FOU shipment opens its customs file. It asks where the goods are, where they go and what happens to them, shows the routes that
  fit with their reason and legal source, brings the checklist, keeps what customs did with its proof, and leads to the compliance modules that apply. When no route fits, a second person decides after a legal review.
  Nothing is sent to customs, and no lawyer has approved the rules yet.
- STEP 5 has a path for each flow. FIN and FOU go to the customs module when STEP 4 is finished: CUSTOMS has a tab TO DECLARE, where an ICD or ECD starts filled in from the shipment and its orders. LIN goes
  to the warehouse to be unloaded and LOU to be loaded, on the new page WAREHOUSE or on the shipment: date and hour, quantities, damage, paper number and note. The next team gets a notice.
- The badge CST stands beside COMPLIANCE MODULES, because all compliance modules start from Customs, and a new badge LOG stands beside LOGISTICS MODULES, in the side menu and in SYSTEM SETTINGS. CST opens CUSTOMS and LOG opens SHIPMENTS.
- ALL SETTINGS has the card SHIPMENT STATUS SETTINGS for the Portal Super Admin: the name and colour of each status on My MAP, and which recorded events lead to it for imports, exports and mainland shipments.
- Master Data has the list EVENT CODE: every event that is recorded for a shipment, in 12 languages.
- The page of a shipment has the card DATES OF THE STATUS, where the actual dates behind its status are corrected.
- A truck is known by its truck number and truck loading date, as a ship is by vessel and voyage. STEP 4 and the portal of the service provider ask for both, the road consignment note shows them, and shipments
  of one organization with the same two travel in one truck on My MAP.
- Every site has a defined place: a UN/LOCODE, or a location from LOCATIONS & SITES that can be added in the same form. It is asked for sites of organizations and external organizations, customs sites and
  warehouses. The card SITES WITHOUT A PLACE on the page LOCATIONS & SITES lists the older sites that still need one. A location can have a latitude and a longitude for My MAP.
- External organizations of the own country show where they are behind their name, on every page and on My MAP: (MNL) mainland, (FZN) free zone, (EZN) economic zone. It is chosen in the window of the
  organization, part MAINLAND OR ZONE. Printed papers and files keep the registered name.
- My MAP says Arrived for a shipment that reached its port, airport or site, no longer Arrived at port, in all 12 languages.
- My MAP calls a shipment that customs has cleared Released, no longer Cleared by customs, in all 12 languages.
- The names, numbers and notes of the sample organizations no longer hold the word demo; an approval made up for them says Sample data. Try a demo on the sign-in page stays.
- SHIPMENTS has a new first tab, 0_ORDERS: the approved purchase and sales orders with goods that are on no shipping request or shipment yet, in five groups by the week of their readiness day (Saturday to Thursday):
  DELAYED 2 WEEKS, DELAYED 1 WEEK, READY, READY NEXT WEEK and NOT READY. An opened order shows what is left to ship and starts a shipping request.
- Purchase and sales orders have a readiness day, entered in the order, in the Excel form (Ready On), from a mapped report, by the ERP (`ready_on`) or in the tab 0_ORDERS.
- Every card that opens and closes starts closed, on every page and on every visit, also the step that waits in an opened shipment, the orders of a shipment and the cards of ALL SETTINGS.
- STEP 4 depends on the flow. FIN has an ACID number and FOU a UCRD number (called UCR before), both filled in before the booking is requested. LIN and LOU get a number from the app, such as
  NIL-LCND-0001, have no cut-offs, and their arrival at the facility is planned with date and hour.
- THE TRIGGER reads the invoice and packing list of a shipping request, both optional, for Purchasing (FIN, LIN) and Sales (FOU, LOU). The invoice is shown beside the entered quantities and the order, with the
  differences marked; the packing list gives weight, CBM and packages for the Logistics team. The files are not saved. A PDF or picture that is read by AI can have 3 MB.
- On My MAP a delivered shipment stands at its destination facility, not in the port any more. When nobody knows where that is, it is in the list only and its card says so.
- The card THE SHIPMENT shows the picture of its mode of transport (container, plane, truck, courier van), no longer always a ship; while none is chosen it shows a plane, a ship and a truck together.
- The filters of My MAP have Equipment: every type of container and truck, CBM and KGM. Its search takes up to 20 words, with spaces or commas between them, and each can be a part of a text: also of the
  item codes, names and order numbers of a PO or SO, now for shipments delivered long ago too. Delivered shipments come last in the list.
  The orders and their items are for searching only, the list does not show them.
- On My MAP a truck (FTL, LTL, GRP) never stands in a seaport. It loads at the facility of origin, stands in transit at the cross-border customs site of its route with its cargo inside, and is
  delivered at the destination facility. Without a border crossing it drives between its two facilities.
- Lists and cards of shipments show, each on its own line, the number, the equipment, the shipper, the consignee, the route, storage and demurrage. My MAP shows the badge of the flow, FIN, FOU, LIN
  or LOU, beside the number in place of the words Import, Export and Local.
- Each line of SHIPMENTS shows the country of the vendor or customer. An opened line shows its orders with their goods above the card to work on; each order opens and closes.
- Only the Portal Super Admin, the Portal Admin, the Logistics Director and the Logistics Manager open a whole shipping request. The others are taken to its line in SHIPMENTS, where the
  movement, the services and the tender can all be changed, not only the part that is needed next.
- Every field where an Incoterm is chosen shows two groups, MULTIMODAL (EXW, FCS, FCC, CPT, CIP, DAP, DPU, DDP) and MARITIME (FAS, FOB, CFR, CIF), each term with its name, in 12 languages: the
  new shipping request, purchase and sales orders, the check of an upload and the customs invoice. The pages of a shipment show the name beside the code.
- STEP 4 goes on until the goods are loaded. The Logistics team fills in the ACID number before a booking is requested, and says which bill the service provider makes: MBL or HBL, MAWB or HAWB, its
  type, originals and copies, for the shipment or for each shipper or consignee. The service provider answers with the booking confirmation number and the expected loading dates, fills in each step until
  the goods are on board, and sends the drafts, which the Logistics team approves or sends back.
- A price of a contract or a tariff can be for some modes of transport only, for a truck, for a step of weight or volume, for the country the goods come from, or for one product. The tender and the
  offers of a shipment take the prices that fit. The page CONTRACTS & TARIFFS shows all prices under their service, and an authority is a kind of party.
- SHIPMENTS has nine tabs in the order of the work: 1_TRIGGER, 2_PLANNING, 3_SHIPMENT, 4_JOURNEY, 5_ARRIVED, 6_CUSTOMS, 7_DELIVERED, 8_ON HOLD and 9_CANCELLED.
- ACT AS says when it has ended by itself after 2 hours. Before, its bar went on naming the other organization over the empty lists of one's own.
- My MAP and the consignments of Landed cost are filtered by master category of transport, OFR, AFR, IRF and DRF, instead of sea, air, road, rail and express. The buttons come from Master Data.
- An organization can give its own column (+ COLUMNS) the type Lookup: the value is chosen from countries, ports, currencies, units, HS codes, modes of transport, or its own vendors,
  customers, goods & services and locations & sites. The database offers no records of another organization.
- An uploaded Excel file is checked against the list of a Lookup column: a row of goods & services or locations & sites whose value is not in the list stays out, with the row, the column
  and the value named. The Master Data import checks the same.
- On a phone the lines of a purchase or sales order keep their height in the order's window; a long order head squeezed them out of sight.
- Each mode of transport belongs to a master category: OFR Ocean Freight (FCL, LCL, CNS), AFR Air Freight (AFR, FEX), IRF International Road Freight (FTL, LTL, GRP) and DRF Mainland Road
  Freight (DOM, DEX). They are a list of Master Data, in 12 languages. THE JOURNEY of a shipment and the booking of the service provider show the category and the mode.
- The close-up of My MAP shows each load type as it is: FCL with the number and types of its containers, LCL as one pallet and CNS as several in a see-through container, LTL as one pallet and
  GRP as several in a closed trailer, without the trailer at a port or site, and air freight as a pallet with its weight written on it.
- DOM has an open trailer, TRO, and a closed one, TRC, in place of T45; shipments, quotes and prices that said T45 say TRC. FCL and CNS have five more container types, 20OT, 40OT, 20RF, 20FR and
  20TK, which My MAP draws and the size codes of ISO 6346 name.
- The lists of purchase and sales orders, and the check of an upload, name the goods and services of an order instead of counting them: the first three, and how many more.
- Every table of every page sorts on each of its columns: a click on the name of a column sorts up, a second one down, a third brings the order of the page back. The line between two column
  names is dragged to make a column wider or narrower. COLUMNS above a table also sets the font size, and calls the column of buttons ACTIONS.
- An uploaded or typed purchase or sales order counts at once, without a second person's check. The page APPROVED ORDERS is gone; its lines, differences, machinery and connected systems are tabs of
  PURCHASE ORDERS and SALES ORDERS.
- Each organization type has its categories (LSP ten, MFG, BNK, TRD, SVC, GOV, NGO, NPO, IGO, FGE), in 12 languages. They are ticked in the window of an external organization, one or
  more, and the list can be filtered by them. The steps of a process, the quotations and the contracts use the ten of LSP.
- SHIPMENTS has a tab for each status: SHIPPING REQUESTS, ORDER, TRANSPORT, CUSTOMS, DELIVERY, ON HOLD, COMPLETED and CANCELLED, each with how many shipments it has and how many are late. A shipment
  opens under its line with the step that waits and its form, a shipping request with what it still needs. The list can be filtered by module and searched by reference, organization or order.
- FCA is split in two everywhere: FCS (Free Carrier, shipper premises) and FCC (Free Carrier, carrier premises), 12 delivery terms instead of 11. Under FCS the buyer pays the
  way to the carrier, under FCC the seller. An order that says only FCA is answered with the question which one is meant; printed papers show FCA with its place.
- THE TRIGGER, step 1 of every process: Purchasing creates the FIN and LIN shipping requests and Sales the FOU and LOU ones, each with its own number. The vendor or customer is chosen first,
  then whole orders or single goods of one or more approved orders, each in full or in part. A request has one vendor or customer.
  It does not ask for the B/L type and the number of originals: they are not the work of Purchasing or Sales.
- A vendor or customer is either foreign (FIN, FOU) or local (LIN, LOU), never both. The country says which one; the Logistics team can correct it in the window of the
  organization, for example for a supplier in a free zone.
- A vendor or customer creates a shipping request itself in MY PORTAL. It sees only the approved orders issued to it, without prices; the team of the
  organization and its managers are told.
- THE PLAN, step 2 of every process: on the page of a shipment the Logistics team chooses the mode of transport,
  the origin and destination facility, and for FIN and FOU the ports of loading, transit, discharge and filing. The usual routes of a vendor or customer, one
  for each mode of transport, are set in its own window (USUAL ROUTES) or while planning, and fill the next plan. THE TRIGGER no longer asks for the mode of transport and the ports.
- THE MOVEMENT and the usual routes: in FIN and LIN the origin facility is one of the vendor in the country of origin, in FOU and LOU the destination facility is one
  of the customer in the country of destination, never one of the organization itself. The box says whose facilities it lists.
- The card THE MOVEMENT shows every word in full: the mode and the facilities in one row, the ports with their names in the next.
- Approvals go to the Logistics Manager. In an organization with a Logistics Director they go to the Director, who can delegate them to the Logistics Manager
  in LD/LM Management and take them back.
- THE SERVICE, the second part of THE PLAN: the Logistics team chooses the services of each move from Goods & Services. The Incoterm cost rules in Master Data
  now have one row for each mode of transport; what the organization arranges by the Incoterm is ticked at first.
- THE TENDER, the third part of THE PLAN: for each service the Logistics team uses the contract or tariff that covers it, or asks for a spot quote, for this
  shipment only. Spot quotes go into a tender with its own number, to at most five service providers that work with the mode of transport of the shipment
  (MODES OF TRANSPORT in the window of a logistics provider, carrier or customs broker). With every service contracted the shipment goes to step 3.
- THE TENDER lists its services by node, from the origin facility to the destination facility. A contract can be marked as a tariff of an authority, a port or a
  terminal, and a rate shows its price where it is chosen.
- The request for a spot quote: the Logistics team sends a tender to its service providers with 8, 24 or 48 hours to respond, up to three preferred carriers
  or the free choice of the provider among the approved carriers (2PL), and the equipment types the freight is asked for. The providers get it in their portal
  and by e-mail and send one complete quote with their own reference; RATE COMPARISON shows the offers side by side.
- THE SHIPMENT, step 3 of every process: NEW SHIPMENT shows the open shipping requests by flow, mode of transport and country of origin. The Logistics team
  loads one or more of them, chooses the equipment and its quantity, and submits. With one service provider the shipment gets its number at once; with several the
  Logistics Manager or Director compares them side by side and assigns one first. The process steps start with the shipment.
- The equipment stands behind the number of a shipment, such as (2/20GP, 1/40HC), (1.67/CBM) or (1/DBB, 2/JMB). On its page the rates offered for each type
  stand beside the equipment that was used.
- A shipping request can only be cancelled. The Logistics team fills in the bill of lading on the shipment.
- THE COMPARISON: a form for each tender shows every offer with the better rate and the better transit time, in EGP. The Logistics team selects an
  offer and sends it to the Logistics Manager or Director, who get a notice and an e-mail; the approval assigns the service provider and the carrier, and every provider is told in its portal.
- THE TENDER is one card with the rates, the tender numbers, the requests and the comparison. The Incoterm stands at THE SERVICE. Prices of contracts are
  shown to the Logistics Manager and the Logistics Director only.
- Shared inbox: an e-mail that is moved, read or archived while the list still loads no longer comes back into the list.
- Domestic Express (DEX) is a mode of transport of LIN and LOU shipments, in THE PLAN, the usual routes and on My MAP.
- Modes of transport, load types and trucks are shown with their code first: AFR-AIRFREIGHT, FEX-FOREIGN EXPRESS, FCL-FULL CONTAINER LOAD.
- LIN and LOU have two modes of transport, DOM and DEX. The trucks TMN, DBB, JMB and T45 are no modes any more but the equipment of DOM: a shipment keeps its
  truck, a DOM tender asks the freight for each of them, and new references say DOM.
- The parts of THE PLAN, every mode of transport and every type of equipment have their own icon, and My MAP shows a Domestic Express (DEX)
  shipment as a courier van.
- LANDED COST: the consignments show and are filtered by mode of transport (All, Sea, Air, Road, Rail, Express) and port of discharge.
- The 1 % for goods exported under an own trademark from 1 November 2026 names its paper, the new export support programme for engineering industries. It stays not confirmed: the paper covers that sector only.
- Export support adds an incentive for goods exported under an own registered trademark: 2 % of the value for exports released up to 31 October 2026,
  1 % from 1 November 2026. SUPPORT PROGRAMMES keeps the trademarks and the rates with their days; a claim suggests the trademark of the brand.
- TEMPORARY ADMISSION: duty and VAT stay suspended until a letter of the Industrial Control Authority accepts what the export used, waste included, and
  the guarantee of the import is not released before. The pages of obligations, guarantees and reports show what waits for a letter.
  An export declaration counts only as a whole: while one of its goods has no letter or no saved consumption, all of it waits. An import is settled in parts.
- MADE FOR: a line of a purchase order says how much of it is bought for which sales order; the rest is stock. The exports of that sales order use its
  material first, and no other export can take it. A shortage comes from stock only when TAKE THE REST FROM STOCK is ticked.
- An order in a free or economic zone is delivered in parts: DELIVER A PART in the order, with the material that is in it. The rest stays in work.
- Days of containers that are still out raise the landed cost every night, once they were added as a cost.
- A person whose work role only prepares never lets a change of a guarantee count alone, also where the second person is switched off.
- The fiscal year of a large factory opens in under a second again: the duty of the import lines is worked out once, not for every order.
- My MAP on a computer: the legend is opened and closed with the button Legend, as on a phone. It is closed at first.
- MY MAP SETTINGS: the Portal Super Admin sets for everyone at which level each close-up opens, how near a click on cargo goes, how far one press of + and -
  goes on the globe, and how high the globe stays over a picked shipment.
- WORK ROLES: customs, quality, factory and finance people see, prepare or approve in their areas. Giving back a guarantee needs a second person.
- LEGAL SOURCES have a status, their earlier versions and a list of missing papers. A bookmark opened while signed out opens after the sign-in.
- EXCEPTIONS: nothing goes to an authority on an unconfirmed rule without one that another person approved. EXCHANGE RATES: a settlement in another
  currency keeps both amounts, and the books are compared account by account.
- SHARED ORDERS: when a production order used one material from several imports, an approved share says which part belongs to which import.
- APPROVED ORDERS: an approval counts when the ERP sent it or a second person compared it, and every line on a shipment is checked against its order.
- UCR numbers of exports from Egypt, 19 digits from Nafeza, like the ACID numbers of imports: a field of the Export process, taken over by the export
  declaration, shown and found on My MAP, and named on the invoice, packing list, transport document and declaration.
- A new shipment starts from an approved order: a purchase order inbound, a sales order outbound. An order keeps who approved it in the ERP, when, and the
  number of the approval; orders without it are marked, and no shipment starts from them.
- ByKonsol starts from approved purchase orders for materials and approved sales orders for finished goods. The page for purchase requests, there for a
  few hours on 25 December 2026, is taken out.
- APPROVALS: everything that waits for a second person in one list. A manager who is away lets a colleague approve for some days; what waits too long is
  told to the managers and then to the Logistics Director.
- Prices of contracts in steps, with a tax on top; SERVICE LEVELS that are compared with what happened; a message before a contract ends.
- WITHOUT APPROVAL on the control tower: imports without an approval of industrial development and orders without accepted figures, of the last 12
  months.
- Screens stay fast with 1,000 people at once: the rules of who may see what are worked out once for a list.
- COST ADJUSTMENTS and FISCAL YEARS open quickly for a factory with many imports.
- QUANTITIES of a purchase order: confirmed by the supplier, on shipments, received, short, refused and billed. An order that is edited keeps its
  lines, with everything that hangs on them.
- BILLS of service providers beside the price of their contract: one that differs is no cost before a second person accepts it or an amount is agreed.
- Prices of contracts and tariffs keep their history: older shipments keep the prices they had.
- LISTS of the customs pages: search, sorting by a column, pages of 50, views saved under a name in the account of the person, and DOWNLOAD LIST for
  what was found.
- GUARANTEES say what they cover (duty, VAT, other taxes, the monthly charge) and can be changed, claimed by customs, replaced or cancelled, each with
  its paper.
- IN THE BOOKS: Finance reads in the entries of its accounting program, and an adjustment counts as checked only when the same entry and amount are
  there. Finance is told, reminded, and after that the managers.
- EXPORT MONEY & EXPECTED SUPPORT: money received for each export, and what each programme is expected to pay. A programme can ask for a share of
  the export money before a claim is sent.
- FILE OF THE SHIPMENT: what keeps it open, and closing it once nothing does.
- MATERIAL TRACE and CONTROL TOWER: where a lot went and what is in an export, and what needs a person today over all customs modules.
- INDUSTRIAL CONTROL: own, submitted and accepted consumption by kind of loss, orders of the factory with their mass balance, and disagreements.
- INDUSTRIAL DEVELOPMENT: licences, capacity, needs, approvals and their use, and local content by three methods.
- YEARLY RECONCILIATION and SETTLEMENTS: fiscal years, real use against the accepted figures by import line, the duty of what was too much, the
  monthly charge and its VAT as amounts of their own, versions, and closing only with the paper of customs.
- CUSTOMS OBLIGATIONS: every charge by itself, releases for the local market, longer stays and temporary imports.
- COST ADJUSTMENTS: the landed cost before and after a settlement, with the steps of Finance. The first cost stays.
- PLACES of a declaration: port of filing, loading and discharge, with a list of old declarations that lack them.
- Claims in the order of their time, duty back for refused goods, and money without rounding errors. Export support takes what a programme adds and
  takes off, with the rule for it.
- TRY A DEMO on the sign-in page: a visitor chooses a demo organization and comes in as its Logistics Manager, to look and to edit.
  People, rights, passwords, mailboxes, messages, paid AI and uploads are off for visitors. RESET DEMO, on the card DEMO ORGANIZATIONS of the settings
  (Portal Super Admin and Portal Admin), puts back what visitors changed.
- KINDS OF COST name the service of Goods & Services that is bought: a new kind can make its service by itself, and a kind in use can get one. A tax
  has none. The calculation of the landed cost stays the same.
- SHIPMENT DOCUMENTS, a card on the page of a shipment: the commercial invoice, packing list, transport document (bill of lading, air waybill or road
  consignment note), certificates of origin and customs declarations that are linked to it, to look at and to print on the paper of the organization
  with the paper, orientation and design that DOCUMENT SETTINGS gives each document type.
- ECONOMIC ZONE is a regime of a customs declaration, treated like a free zone: goods in custody, duty suspended. A new site can have it too.
- GUARANTEES & CLAIMS (new menu group CUSTOMS & COMPLIANCE): customs guarantees with every use and release, the duty that was really paid
  beside its estimate, claims for duty back (drawback) and export support from draft to money received with approval by a second person,
  deadlines, amounts per currency, and a register of the legal sources with what nobody has confirmed yet.
- FREE & ECONOMIC ZONES: goods in customs custody are counted and closed per period (opening, received, used, released, destroyed, book, counted,
  difference with its reason) by a second person, after which nothing can be dated in the period; a component certificate for a product that
  is sold in the country keeps foreign parts, local parts, costs, price, margin and value in the books apart, and a valuation rule with its
  legal source decides which value customs uses.
- PRODUCTION, a tab of FREE & ECONOMIC ZONES: production orders with the material that was taken into work, returned, lost or became scrap, beside
  what the bill of material says. The book of customs is split over store, work, products and scrap, and local material, products and by-products
  have a balance of their own. A finished order starts a component certificate with its parts. CSV files.
- PROOF OF ORIGIN: a register of certificates and declarations of origin, issued and received, with confirmation by a second person, the answer
  of the authority, suspension, replacement and a warning before the last day; one export is compared under every trade agreement, with each rule
  and its result. Goods received with an import declaration can now be checked under an agreement; before, the check stopped with an error.
- LANDED COST: freight and other costs are divided over the goods of a consignment by value, quantity, weight, volume or pallets; the page shows
  the cost of every lot and unit with its parts, the duty that was paid and what came back of it, as a CSV file too. Each container of a shipment
  counts its own free and charged days, also on My MAP; before, one return day ended the days of all of them.
- QUALIFIED ZONES, a tab of PROOF OF ORIGIN: factories in qualified industrial zones with their qualification, periods with exports and content
  that was bought or worked in, and each required share worked out by itself: met, not met, or evidence is missing. A share comes from a rule with
  its legal source, and a rule that nobody has confirmed gives a result with a condition. A second person closes a period; CSV statement.
- WHAT GOES TOGETHER, a tab of GUARANTEES & CLAIMS: every export that serves several claims, zones or proofs, and which of the eight modules go
  together, exclude each other or still have to be checked, with the legal source. What excludes each other is refused for the same export.
- CUSTODY & DUTY RECOVERY: an import declaration can be taken into custody from the screen, a declaration that is in custody can be saved
  again, and an export consumption names the line of its export declaration.
- Master Data: EQUIPMENT is part of TRANSPORT MODES AND EQUIPMENT, each equipment under the modes that use it (FCL-20G). Mode fields of a form
  offer only modes, container and truck fields each equipment once. A lookup field can be limited to rows with a fixed value.
- My MAP shows the real shipments. A sea route between the two ports is worked out without crossing land, and the ship is placed on it from its
  departure and arrival dates (marked ESTIMATED). An organization's sample shipments go away with its first real shipment that has both ports.
- JOURNEY on the page of a shipment: how it travels, ship or flight, ports, planned and actual departure and arrival.
- My MAP: ships, planes and trucks glide between two updates instead of jumping, and the globe shows day and night with city lights
  (button "Day and night"), also at the time of the replay.
- My MAP counts down the free days of a container (demurrage) and counts up the days in storage at the port of arrival, in the list, on the
  card of the shipment and in two counts above the map. The days, prices and dates are typed in DEMURRAGE AND STORAGE on the page of the
  shipment. Without a price only the days are shown.
- CONTRACTS & TARIFFS (MY ORGANIZATION DATA): contracts with shipping lines, ports and forwarders, and published tariffs, with free days and
  prices per day by port, container size and period, and the signed document. A shipment points at its contract, and My MAP works out the cost.
- ICON LIBRARY (PLATFORM, Portal Super Admin only): every icon in use and where, the icons still needed, and the upload of a dark and a
  light picture that shows for everybody without a release.
- The Incoterm list in Master Data explains each rule of Incoterms 2020: a description in 12 languages, what place to write after the code, where
  the costs pass, who must insure and with which cover, and which rule to use for containers.
- WHATSAPP SETUP beside EMAIL SETUP: the keys of the ByKonsol WhatsApp number are typed in the app, tested with Meta and stored encrypted
  (before: Vercel settings), and every user links the own phone there. WhatsApp calls now use version 25.0 of Meta's API.
- My MAP can be the start page in full screen (MENU LAYOUT, START PAGE AFTER SIGN-IN). The chosen start page now also opens after
  Google, LinkedIn, company SSO, two-step sign-in and Continue, not only after a password.
- Company registration with onboarding (e-mail, Google or LinkedIn); the Portal Super Admin assigns LM or LD.
- The registration form needs a phone number, with the dial prefix and number format of each country from Master Data, and shows the tax ID
  format of the chosen country. A Logistics Director can list up to 20 organizations; a Logistics Manager registers one.
- The registration form asks which modules the organization needs, in two groups: Operations Modules and Compliance Modules.
  Approving the registration switches the chosen modules on, with Customs when a compliance module was chosen.
- Forgot password with a verified recovery e-mail.
- The Companies page and menu entry are now called Organizations, in 12 languages (same address).
- Every other screen, menu and message says organization instead of company, in 12 languages. The Organizations screen moved
  to `/platform/organizations`; old links to `/platform/companies` still open it.
- The Organizations screen and the organization list in Master Data were empty for Portal Admins; they show every client again.
- Twenty database tables and views, such as `core.organization_partners` and `public.organization_mailboxes`, have organization names; no data changed.
- The registration form, its e-mails and Users & Logins say "organization" instead of "company", in 12 languages.
- The UN/LOCODE list has 23 more columns: province, coordinates, time zone, UN function and status, airport and harbour details.
  `CODE_SRC` marks our own codes that the UN uses for another place.
- Coordinates for 3,701 more UN/LOCODE places (© OpenStreetMap contributors, Wikidata), and about 300 wrong positions corrected.
- Lists in Master Data open and search faster: UN/LOCODE in under a second instead of 3 to 4.
- The UN/LOCODE list shows the OpenStreetMap credit, with a link to its licence, in 12 languages.
- New picture icons, one set for dark and one for light, in the side menu and its groups, MENU LAYOUT, Reports, the Admin Panel,
  the workflow editor, the form builder, My MAP, the top bar and the website.
- My MAP has two running timers for each container of an import by sea, with days, hours, minutes and seconds: demurrage counts down the free days that are left, then the time over them, and
  storage counts up the time in the port. The list and the close-up show the most urgent container. Demurrage is counted for FCL only.
- A standard tariff counts for every FCL import without a contract, a chosen tariff or typed values: demurrage 14 free days, then 50 USD a day for 20 feet and 80 USD for 40 or 45 feet; storage from the
  first day, 250 EGP for 20 feet and 400 EGP for 40 or 45 feet. My MAP, the landed cost and the page of the contracts show it.
- The standard tariff and the two timers count for FCL exports too: at the port of loading, from the day the containers entered the port until they are loaded on the vessel. The card DEMURRAGE AND STORAGE of
  an export takes both dates.
- For an FCL import demurrage counts until the container leaves the port, and detention from there until the empty container is returned. The 14 free days are one total for both. My MAP shows a third timer,
  DETENTION, and the days of the containers in the landed cost show both parts.
- For an FCL export storage has 7 free days from the day the full containers entered the port, and detention 10 free days from the day the empty containers were picked up. Both end when the containers are loaded
  on the vessel. The charge of the shipping line is called detention there.

### Fixes

- My MAP opens faster: its data takes less than half the time when an organization has many shipments.
- A day is "in the future" by the time zone of the person who types it. Between midnight and 02:00 in Cairo the app refused the new day
  for orders, stock, permits, payments and customs records.

### Documentation

- Export declarations no longer show import duty and VAT: exported goods pay no import duty and their VAT rate is zero. Duty and VAT of an import are shown in the currency of customs, with the exchange rate of the declaration, on the paper, in the list, in the declaration and in the numbers by place. The paper and the declaration show the price of one unit.
- Architecture description, decision records, contributing guide, commit-message check and changelog script.

## 0.1.0 (2026-12-21)

- First version built from this repository (see README, History).
