// The "How it works" guide. One text for the app page and for the printed PDF.
// Text between ** ** is the exact wording on a button or field. The numbers in
// a step list match the numbers drawn on that picture.
// Every text is [Afrikaans, English]. `pdf: true` = only useful before you are signed in.
export const GUIDE = [
  { id: "begin", title: ["Begin hier", "Start here"], topics: [
    { id: "aanmeld", pdf: true, title: ["Meld aan", "Sign in"],
      intro: ["Jy het nie 'n wagwoord nie. Die app stuur elke keer vir jou 'n kode per e-pos.", "There is no password. The app emails you a code each time."],
      parts: [
        { img: "login1", steps: [
          ["Kies jou taal.", "Choose your language."],
          ["Tik die e-posadres waarmee jy die app gekoop het.", "Type the email address you bought the app with."],
          ["Druk **Stuur my login-kode**.", "Press **Send my login code**."]] },
        { img: "login2", steps: [
          ["Maak jou e-pos oop en tik die ses syfers hier in.", "Open your email and type the six digits here."],
          ["Druk **Verifieer en gaan voort**.", "Press **Verify and continue**."]] }],
      tip: ["Geen kode nie? Kyk in jou Spam of Junk. Maak ook seker dis dieselfde e-posadres as by jou aankoop.", "No code? Look in your Spam or Junk. Also check that it is the same email address you used when you bought."] },
    { id: "besigheid", pdf: true, title: ["Gee jou besigheid 'n naam", "Name your business"],
      intro: ["Die app vra dit net een keer.", "The app asks this only once."],
      parts: [{ img: "new", steps: [
        ["Tik jou besigheid se naam. Het jy nie een nie? Gebruik jou eie naam.", "Type your business name. Don't have one? Use your own name."],
        ["Druk **Skep besigheid**.", "Press **Create business**."]] }],
      tip: ["Die app maak vanself een rekening, **Hoofrekening**. Meer het jy nie nodig om te begin nie.", "The app makes one account for you, **Main account**. You need nothing more to start."] },
    { id: "geld-in", to: "/transaksies", title: ["Teken geld in aan", "Record money in"],
      intro: ["Iemand het jou betaal? Dis geld in. Begin met een betaling van vandag.", "Did someone pay you? That is money in. Start with one payment from today."],
      parts: [{ img: "in", steps: [
        ["Gaan na **Transaksies** en druk **Geld in**.", "Go to **Transactions** and press **Money in**."],
        ["Tik die bedrag, net die syfer. Voorbeeld: 650", "Type the amount, only the number. Example: 650"],
        ["Kies die dag waarop jy die geld gekry het.", "Choose the day you received the money."],
        ["Tik waarvoor dit was. Voorbeeld: Gel-stel", "Type what it was for. Example: Gel set"],
        ["Tik wie betaal het. Voorbeeld: Anna Botha", "Type who paid. Example: Anna Botha"],
        ["Druk **Stoor transaksie**.", "Press **Save transaction**."]] }],
      tip: ["Die res is klaar reg gekies. Is dit jou salaris of jou eie geld? Verander dan **Watter soort geld is dit?**, anders tel dit as verkope.", "The rest is already chosen for you. Is it your salary or your own money? Then change **What kind of money is this?**, or it will count as sales."] },
    { id: "geld-uit", to: "/transaksies", title: ["Teken geld uit aan", "Record money out"],
      intro: ["Alles wat jy vir die besigheid betaal: voorraad, data, huur, advertensies, apps.", "Everything you pay for the business: stock, data, rent, adverts, apps."],
      parts: [{ img: "out", steps: [
        ["Gaan na **Transaksies** en druk **Geld uit**.", "Go to **Transactions** and press **Money out**."],
        ["Tik die bedrag. Voorbeeld: 420", "Type the amount. Example: 420"],
        ["Tik wat jy gekoop het. Voorbeeld: Gel en vyle", "Type what you bought. Example: Gel and files"],
        ["Kies die **Kategorie** wat die beste pas.", "Choose the **Category** that fits best."],
        ["Los dit op **Besigheid**. Was dit vir jouself? Kies **Persoonlik**.", "Leave it on **Business**. Was it for yourself? Choose **Personal**."],
        ["Druk **Stoor transaksie**.", "Press **Save transaction**."]] }],
      tip: ["Nie seker watter kategorie nie? Kies **Ander**. Jy kan dit later verander.", "Not sure which category? Choose **Other**. You can change it later."] },
    { id: "wins", to: "/", title: ["Kyk wat oorbly", "See what is left"],
      intro: ["Gaan na **Oorsig**. Hier sien jy of jy regtig geld maak.", "Go to **Overview**. Here you see whether you are really making money."],
      parts: [{ img: "dash", steps: [
        ["Wat jy hierdie jaar verdien het.", "What you earned this year."],
        ["Wat jy vir die besigheid betaal het.", "What you paid for the business."],
        ["**Wins**: wat oorbly nadat die besigheid se koste betaal is.", "**Profit**: what is left after the business costs are paid."]] }],
      tip: ["Jy werk ongelooflik hard. Jy verdien dit om te weet wat jy regtig oorhou.", "You work incredibly hard. You deserve to know what you really keep."] },
  ] },
  { id: "inbring", title: ["Bring jou ou syfers in", "Bring in your old figures"], topics: [
    { id: "spreadsheet", to: "/bankstaat", hash: "spreadsheet", title: ["Ek het 'n spreadsheet", "I have a spreadsheet"],
      intro: ["Hou jy jou syfers in Excel of Google Sheets? Jy hoef niks oor te tik nie.", "Do you keep your figures in Excel or Google Sheets? You do not have to type anything again."],
      parts: [
        { img: "sheet1", steps: [
          ["Gaan na **Invoer: bank of Excel** en druk **My spreadsheet**.", "Go to **Import: bank or Excel** and press **My spreadsheet**."],
          ["Druk **Kies Excel- of CSV-lêer** en kies jou lêer.", "Press **Choose Excel or CSV file** and choose your file."]] },
        { img: "sheet3", lead: ["Die app wys eers wat dit gelees het. Kyk of die totale dieselfde is as in jou spreadsheet.", "The app first shows what it read. Check that the totals match your spreadsheet."], steps: [
          ["Lyk dit reg? Druk hierdie knoppie. Voor dit word niks gestoor nie.", "Does it look right? Press this button. Nothing is saved before that."]] }],
      tip: ["Verkeerd ingesit? Druk direk daarna **Haal hierdie invoer weer uit**. Jou ander inligting bly net so.", "Put in the wrong file? Press **Take this import out again** straight after. Your other information stays as it is."] },
    { id: "bankstaat", to: "/bankstaat", title: ["Ek wil my bankstaat gebruik", "I want to use my bank statement"],
      intro: ["Gaan na jou bank se webwerf of app en laai jou bankstaat as CSV af. 'n PDF werk nie hier nie.", "Go to your bank's website or app and download your statement as a CSV. A PDF does not work here."],
      parts: [{ img: "bank", steps: [
        ["Gaan na **Invoer: bank of Excel** en bly op **Bankstaat**.", "Go to **Import: bank or Excel** and stay on **Bank statement**."],
        ["Druk **Kies CSV-bankstaat** en kies die lêer wat jy afgelaai het.", "Press **Choose CSV bank statement** and choose the file you downloaded."]] }],
      after: ["Gaan deur die lys. Merk salaris as **Salaris** en jou eie geld as **Persoonlik**. Druk dan **Voer gekose transaksies in**.", "Go through the list. Mark salary as **Salary** and your own money as **Personal**. Then press **Import selected transactions**."],
      tip: ["Die app herken wat klaar in is en wys dit vir jou, sodat dit nie twee keer tel nie. Gebruik tog net een van die twee vir dieselfde maande: spreadsheet of bankstaat.", "The app recognises what is already in and shows you, so it does not count twice. Still, use only one of the two for the same months: spreadsheet or bank statement."] },
  ] },
  { id: "elke-dag", title: ["Elke dag se werk", "Your everyday work"], topics: [
    { id: "strokie", to: "/transaksies", title: ["Skandeer 'n strokie", "Scan a receipt"],
      intro: ["Neem 'n foto, dan tik die app die meeste vir jou in.", "Take a photo and the app fills in most of it for you."],
      parts: [{ img: "scan", steps: [
        ["Gaan na **Transaksies** en druk **Skandeer strokie**.", "Go to **Transactions** and press **Scan receipt**."],
        ["Druk **Neem 'n foto**. Lê die strokie plat, in goeie lig.", "Press **Take a photo**. Lay the receipt flat, in good light."]] }],
      tip: ["Kyk altyd self of die bedrag en datum reg is voor jy stoor. Die app lees nie elke strokie foutloos nie.", "Always check the amount and date yourself before you save. The app does not read every receipt perfectly."] },
    { id: "faktuur", to: "/klante", title: ["Maak en stuur 'n faktuur", "Make and send an invoice"],
      intro: ["Gaan na **Klante en fakture**. Doen Prent 1 net die eerste keer.", "Go to **Clients and invoices**. Do Picture 1 only the first time."],
      parts: [
        { img: "inv0", lead: ["Blaai af na **Wat moet van jou op die faktuur wys?**", "Scroll down to **What should the invoice show about you?**"], steps: [
          ["Tik jou besigheid se naam, selfoon en e-pos.", "Type your business name, cellphone and email."],
          ["Tik jou bankbesonderhede. Druk dan **Stoor**.", "Type your bank details. Then press **Save**."]] },
        { img: "inv1", steps: [
          ["Druk **Nuwe faktuur**.", "Press **New invoice**."],
          ["Kies jou klant, of **+ Nuwe klant**.", "Choose your client, or **+ New client**."],
          ["Nuwe klant? Tik die naam en selfoon.", "New client? Type the name and cellphone."],
          ["Tik waarvoor hulle betaal. Voorbeeld: Gel-stel", "Type what they are paying for. Example: Gel set"],
          ["Tik die prys. Voorbeeld: 650", "Type the price. Example: 650"]] },
        { img: "inv1b", steps: [
          ["Merk dit net as die klant klaar betaal het.", "Tick this only if the client has already paid."],
          ["Druk **Stoor en wys faktuur**.", "Press **Save and show invoice**."]] },
        { img: "inv2", steps: [
          ["Druk **Stuur faktuur (PDF)** en kies WhatsApp of e-pos.", "Press **Send invoice (PDF)** and choose WhatsApp or email."]] }],
      tip: ["Die app stuur niks self nie. Jy kies die klant en druk self Stuur.", "The app never sends anything by itself. You choose the client and press Send yourself."] },
    { id: "betaal", to: "/klante", title: ["Die klant het betaal", "The client has paid"],
      intro: ["Doen dit sodra die geld in is. Die app sit dit vanself by Geld in.", "Do this as soon as the money is in. The app adds it to Money in for you."],
      parts: [
        { img: "paid1", steps: [
          ["Gaan na **Klante en fakture** en druk **Fakture**.", "Go to **Clients and invoices** and press **Invoices**."],
          ["Druk **Geld ontvang** by die regte klant.", "Press **Money received** next to the right client."]] },
        { img: "paid2", steps: [
          ["Kyk of die bedrag en datum reg is en druk **Stoor betaling**.", "Check the amount and date and press **Save payment**."]] }],
      tip: ["Moenie dieselfde geld nog 'n keer by Geld in tik nie, anders tel dit twee keer.", "Do not type the same money again under Money in, or it will count twice."] },
    { id: "prys", to: "/pryse", title: ["Werk uit wat jy moet vra", "Work out what to charge"],
      intro: ["Gaan na **Wat moet ek vra?** en kyk of jou prys regtig vir jou werk.", "Go to **What should I charge?** and see whether your price really works for you."],
      parts: [
        { img: "pr1", steps: [
          ["Tik wat jy per maand vir jouself wil verdien. Voorbeeld: 12000", "Type what you want to earn for yourself each month. Example: 12000"],
          ["Tik hoeveel uur per week jy vir kliënte werk. Voorbeeld: 30", "Type how many hours a week you work for clients. Example: 30"],
          ["Tik wat jy elke maand betaal, soos huur en data. Druk dan **Stoor en gaan aan**.", "Type what you pay every month, such as rent and data. Then press **Save and continue**."]] },
        { img: "pr2", steps: [
          ["Kies jou soort werk.", "Choose your kind of work."],
          ["Tik hoe lank een werk neem. Voorbeeld: 1 uur 30 minute", "Type how long one job takes. Example: 1 hour 30 minutes"],
          ["Tik wat elke produk kos. Voorbeeld: 300", "Type what each product costs. Example: 300"],
          ["Tik vir hoeveel werke dit hou. Voorbeeld: 20", "Type how many jobs it lasts for. Example: 20"]] },
        { img: "pr3", lead: ["Onder aan die bladsy sien jy wat jy moet vra, en of jou prys nou goed genoeg is.", "At the bottom you see what to charge, and whether your price now is good enough."], steps: [] }] },
    { id: "regmaak", to: "/transaksies", title: ["Maak 'n fout reg", "Fix a mistake"],
      intro: ["Enige iets wat jy gestoor het, kan jy weer verander.", "You can change anything you have saved."],
      parts: [{ img: "all", steps: [
        ["Gaan na **Transaksies** en druk **Alles**.", "Go to **Transactions** and press **All**."],
        ["Druk **Wysig** by die een wat verkeerd is. Maak dit reg en druk **Werk transaksie by**.", "Press **Edit** next to the wrong one. Fix it and press **Update transaction**."]] }] },
  ] },
  { id: "maand", title: ["Elke maand en SARS", "Every month and SARS"], topics: [
    { id: "verslae", to: "/verslae", title: ["Kyk na jou maand", "Look at your month"],
      intro: ["Gaan na **Verslae**. Doen dit een keer per maand.", "Go to **Reports**. Do this once a month."],
      parts: [{ img: "rep", steps: [
        ["Druk **My geld**.", "Press **My money**."],
        ["Kies die maand.", "Choose the month."],
        ["Hier is jou wins vir daardie maand.", "Here is your profit for that month."]] }],
      tip: ["Gebruik jy 'n boekhouer? Druk **Vir my boekhouer** en laai alles in een lêer af.", "Do you use a bookkeeper? Press **For my bookkeeper** and download everything in one file."] },
    { id: "begroting", to: "/begroting", title: ["Maak 'n begroting vir jou besigheid", "Make a budget for your business"],
      intro: ["Gaan na **Begroting**. Jy tik net wat jy beplan. Wat regtig gebeur het, haal die app self uit jou transaksies.", "Go to **Budget**. You type only what you plan. What really happened, the app takes from your transactions."],
      parts: [
        { img: "bud1", steps: [
          ["Druk **My besigheid**.", "Press **My business**."],
          ["Kies die maand.", "Choose the month."],
          ["Druk **Stel vir my 'n begroting voor**. Dit gebruik jou vorige maande.", "Press **Suggest a budget for me**. It uses your previous months."]] },
        { img: "bud2", steps: [
          ["Verander wat jy wil onder **Begroot**. Voorbeeld: 2000", "Change what you like under **Budget**. Example: 2000"],
          ["Hier sien jy wat nog oor is, of wat te veel was.", "Here you see what is left, or what was too much."]] }],
      after: ["Tevrede? Druk onder aan die bladsy **Gebruik hierdie begroting vir die res van die jaar**. Die app stoor self terwyl jy tik.", "Happy with it? At the bottom, press **Use this budget for the rest of the year**. The app saves by itself while you type."],
      tip: ["Druk **Jaar tot nou** om al jou maande saam te sien.", "Press **Year so far** to see all your months together."] },
    { id: "huisbegroting", to: "/begroting", hash: "huis", title: ["Maak 'n begroting vir jou huis", "Make a budget for your household"],
      intro: ["Jou huis se geld staan apart en tel nie by jou besigheid se wins of belasting nie.", "Your household money is kept apart and does not count in your business profit or tax."],
      parts: [{ img: "bud3", steps: [
        ["Gaan na **Begroting** en druk **My huis**.", "Go to **Budget** and press **My household**."],
        ["Tik wat jy beplan. Voorbeeld: 4000 vir kos", "Type what you plan. Example: 4000 for food"],
        ["Tik wat jy regtig betaal het. Voorbeeld: 3200", "Type what you really paid. Example: 3200"],
        ["Weer kos gekoop? Druk **Tel nog by** en tik net die nuwe bedrag.", "Bought food again? Press **Add more** and type only the new amount."]] }],
      tip: ["Bo-aan sien jy **Geld wat oorbly**. Gee elke rand 'n doel, ook vir spaar.", "At the top you see **Money left over**. Give every rand a purpose, savings too."] },
    { id: "belasting", to: "/sars", title: ["Sien jou belasting", "See your tax"],
      intro: ["Gaan na **SARS-beplanning**. Die app gebruik die syfers wat jy klaar ingesit het.", "Go to **SARS planning**. The app uses the figures you have already put in."],
      parts: [
        { img: "sars1", steps: [
          ["Druk **My belasting**.", "Press **My tax**."],
          ["Kry jy ook 'n salaris? Tik jou bruto salaris vir die hele jaar. Voorbeeld: 180000", "Do you also earn a salary? Type your gross salary for the whole year. Example: 180000"],
          ["Tik die PAYE wat jou werkgewer vir die jaar aftrek. Dit staan op jou betaalstrokie of IRP5.", "Type the PAYE your employer takes off for the year. It is on your payslip or IRP5."]] },
        { img: "sars2", lead: ["Blaai af en druk **Stoor my besonderhede**. Daaronder sien jy omtrent wat jy nog aan SARS moet betaal.", "Scroll down and press **Save my details**. Below that you see roughly what you still owe SARS."], steps: [] }],
      tip: ["Werk jy net vir jouself? Los salaris en PAYE leeg. Dis 'n raming om jou te help beplan, nie belastingadvies nie.", "Do you only work for yourself? Leave salary and PAYE empty. This is an estimate to help you plan, not tax advice."] },
    { id: "geld-opsy", to: "/sars", title: ["Sit geld opsy vir SARS", "Put money aside for SARS"],
      intro: ["Gaan na **SARS-beplanning** en druk **Geld opsy**. So is die geld daar wanneer SARS dit wil hê.", "Go to **SARS planning** and press **Money set aside**. That way the money is there when SARS wants it."],
      parts: [{ img: "jar", steps: [
        ["Kies hoeveel % van jou wins jy wil wegsit en druk **Stoor %**.", "Choose what % of your profit you want to put aside and press **Save %**."],
        ["Hier sien jy hoeveel geld nou in jou potjie is.", "Here you see how much is in your pot now."]] },
        { img: "jar2", lead: ["Skuif die geld by jou bank na 'n spaarrekening. Teken dit dan hier aan.", "Move the money to a savings account at your bank. Then record it here."], steps: [
        ["Tik die bedrag wat jy geskuif het. Voorbeeld: 1500", "Type the amount you moved. Example: 1500"],
        ["Druk **Stoor inskrywing**.", "Press **Save entry**."]] }],
      tip: ["**Tiende / Gee** in die kieslys werk presies dieselfde.", "**Tithe / Giving** in the menu works in exactly the same way."] },
  ] },
  { id: "hulp", title: ["As jy vashaak", "If you get stuck"], faq: [
    [["Ek sien nie my syfers nie", "I cannot see my figures"], ["Kyk bo-aan by **Jaar waarmee ek werk**. Kies die regte jaar. 2027 beteken 1 Maart 2026 tot 28 Februarie 2027.", "Look at **Year I am working on** at the top. Choose the right year. 2027 means 1 March 2026 to 28 February 2027."]],
    [["Ek wil die taal verander", "I want to change the language"], ["Gaan na **Instellings**, kies **App-taal** en druk **Stoor instellings**.", "Go to **Settings**, choose **App language** and press **Save settings**."]],
    [["Die app sê daar is 'n nuwe weergawe", "The app says there is a new version"], ["Druk gerus die knoppie. Jou inligting bly net soos dit is.", "Go ahead and press the button. Your information stays exactly as it is."]],
    [["My salaris en besigheid is in een rekening", "My salary and business share one account"], ["Dit is reg so. Merk jou salaris as **Salaris** en eie aankope as **Persoonlik**, dan tel dit nie by jou wins nie.", "That is fine. Mark your salary as **Salary** and your own purchases as **Personal**, and they will not count in your profit."]],
    [["Ek het 'n nuwe foon of rekenaar", "I have a new phone or computer"], ["Meld aan met dieselfde e-posadres. Alles is daar. Jy kan drie toestelle gebruik. Haal 'n ou een by **Instellings** af.", "Sign in with the same email address. Everything is there. You can use three devices. Remove an old one under **Settings**."]],
  ] },
];

// Picture addresses are resolved at build time; the phone only downloads the ones that are opened.
