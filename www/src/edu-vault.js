const BUCKET = "edu-vault";
const makeConversationId = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i=0;i<16;i++) bytes[i]=Math.floor(Math.random()*256);
  bytes[6]=(bytes[6]&0x0f)|0x40; bytes[8]=(bytes[8]&0x3f)|0x80;
  const h=[...bytes].map(x=>x.toString(16).padStart(2,"0")).join("");
  return h.slice(0,8)+"-"+h.slice(8,12)+"-"+h.slice(12,16)+"-"+h.slice(16,20)+"-"+h.slice(20);
};
const $ = (root,id) => root.querySelector("#"+id);
const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const allowed = new Set(["application/pdf","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.ms-powerpoint","application/vnd.openxmlformats-officedocument.presentationml.presentation","image/jpeg","image/png"]);
const maxBytes = 30 * 1024 * 1024;

export function initEduVault(client) {
  if (!client || document.getElementById("apcEduVault")) return;
  const root = document.createElement("section");
  root.id = "apcEduVault";
  root.innerHTML = `
  <style>
  #apcEduVault{margin:22px 0;color:var(--text);font:inherit}
  #apcEduVault .ev-shell{border:1px solid var(--line);border-radius:20px;background:linear-gradient(145deg,#13243b,#0d192b);padding:clamp(16px,3vw,26px);box-shadow:0 10px 28px #0002}
  #apcEduVault .ev-head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;flex-wrap:wrap}
  #apcEduVault h2{margin:5px 0 7px;font-size:clamp(23px,3vw,31px)}
  #apcEduVault p{color:var(--muted);line-height:1.6}
  #apcEduVault .ev-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0}
  #apcEduVault .ev-tabs button{background:#203653;color:var(--text);border:1px solid #3b5270}
  #apcEduVault .ev-tabs button.active{background:var(--mint);color:#062117;border-color:var(--mint)}
  #apcEduVault .ev-panel{border:1px solid var(--line);border-radius:15px;background:#0e1b2d;padding:17px;margin-top:12px}
  #apcEduVault input,#apcEduVault select,#apcEduVault textarea{width:100%;min-height:44px;padding:11px 13px;margin:5px 0 11px;border-radius:10px;border:1px solid #344966;background:#091626;color:var(--text);font:inherit}
  #apcEduVault textarea{min-height:92px;resize:vertical}
  #apcEduVault label{display:block;font-size:12px;color:var(--muted);font-weight:700}
  #apcEduVault input[type=checkbox]{width:auto;min-height:0}
  #apcEduVault .ev-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
  #apcEduVault .ev-results{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:14px}
  #apcEduVault .ev-card{border:1px solid var(--line);border-radius:13px;background:#14243a;padding:15px;min-width:0}
  #apcEduVault .ev-card h4{margin:0 0 7px;font-size:15px;overflow-wrap:anywhere}
  #apcEduVault .ev-meta{font-size:12px;color:var(--muted);line-height:1.6}
  #apcEduVault .ev-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
  #apcEduVault .ev-actions button{padding:9px 12px}
  #apcEduVault .ev-status{font-size:12px;white-space:pre-wrap;color:var(--mint);margin-top:9px;min-height:16px}
  #apcEduVault .ev-chat{display:flex;flex-direction:column;gap:10px;max-height:420px;overflow:auto;margin:12px 0}
  #apcEduVault .ev-msg{padding:18px 21px;border:1px solid #37658e;border-radius:15px;white-space:normal;line-height:1.8;max-width:100%;width:100%;overflow-wrap:anywhere;font-size:16px}#apcEduVault .ev-msg.assistant{background:linear-gradient(145deg,#102f50,#0b2744);color:#f1f7ff}#apcEduVault .ev-msg.assistant p{font-size:16px;line-height:1.85;color:#e5effa;margin:0 0 13px}#apcEduVault .ev-msg.assistant h2,#apcEduVault .ev-msg.assistant h3,#apcEduVault .ev-msg.assistant h4{font-size:19px;line-height:1.4;color:#fff;margin:17px 0 8px}#apcEduVault .ev-msg.assistant ul,#apcEduVault .ev-msg.assistant ol{padding-left:25px;margin:7px 0 15px}#apcEduVault .ev-msg.assistant li{padding:3px 0;line-height:1.75}#apcEduVault .ev-msg.assistant a{color:#8ed4ff;text-decoration:underline;overflow-wrap:anywhere}#apcEduVault .ev-chat{max-height:none;overflow:visible}#apcEduVault .ev-msg.user{max-width:85%;width:auto;font-size:15px}#apcEduVault .ev-context{background:linear-gradient(125deg,#0e3760,#0a2949);border:1px solid #376f9e;padding:17px;border-radius:16px}#apcEduVault .ev-context-title{font-size:13px;color:#a7d7ff;letter-spacing:.09em}#apcEduVault label{font-size:14px!important;line-height:1.5!important}#apcEduVault input,#apcEduVault select,#apcEduVault textarea{font-size:15px!important;min-height:48px!important}#apcEduVault textarea#evQuestion{font-size:17px!important;line-height:1.75!important;min-height:160px!important;padding:17px!important}#apcEduVault .ev-panel{max-width:100%;padding:20px;background:linear-gradient(145deg,#0d2d4e,#09233e)}#apcEduVault .ev-results{grid-template-columns:repeat(2,minmax(0,1fr))}#apcEduVault .ev-card{background:linear-gradient(145deg,#12395e,#0b2947);padding:18px}#apcEduVault .ev-card h4{font-size:17px;line-height:1.45;color:#fff}#apcEduVault .ev-meta{font-size:13px;line-height:1.7;color:#c5d9ec}#apcEduVault .ev-small{font-size:13px;line-height:1.65}#apcEduVault .ev-status{font-size:14px;line-height:1.6}@media(max-width:760px){#apcEduVault .ev-results{grid-template-columns:1fr}#apcEduVault .ev-msg.assistant{padding:15px;font-size:15px}#apcEduVault .ev-msg.assistant p{font-size:15px}}
  #apcEduVault .ev-msg.user{align-self:flex-end;background:#173b3a;border-color:#28675a}
  #apcEduVault .ev-msg.assistant{align-self:flex-start;background:#182a42}
  #apcEduVault .ev-small{font-size:11px;color:var(--muted)}
  #apcEduVault .ev-empty{padding:20px;text-align:center;color:var(--muted);border:1px dashed var(--line);border-radius:12px;grid-column:1/-1}
  @media(max-width:760px){#apcEduVault .ev-grid,#apcEduVault .ev-results{grid-template-columns:1fr}}
  </style>
  <div class="ev-shell">
    <div class="eyebrow">DWSE TECHNOLOGIES · LEARNING PLATFORM</div>
    <div class="ev-head"><div><h2>📚 AnywherePC EduVault</h2><p>Past examination papers, learning resources and an AI tutor — available on Android, Windows and the web.</p></div><span class="pill online">CROSS-DEVICE</span></div>
    <div class="ev-tabs" role="tablist">
      <button type="button" class="active" data-tab="archive">Past Questions & Resources</button>
      <button type="button" data-tab="finder">Live Past Paper Finder</button>
      <button type="button" data-tab="sources">Official Ghana Library Sources</button>
      <button type="button" data-tab="tutor">Ask the AI Tutor</button>
      <button type="button" data-tab="contribute">Contribute a Paper</button>
    </div>
    <section class="ev-panel" data-panel="archive">
      <div class="ev-grid">
        <label>Search papers, subjects or institutions<input id="evSearch" placeholder="e.g. TaTU BTech IT programming 2025/2026"></label>
        <label>Country<input id="evCountry" placeholder="Any country"></label>
        <label>Resource type<select id="evType"><option value="">All resources</option><option value="past_question">Past questions</option><option value="lecture_note">Lecture notes</option><option value="textbook">Textbooks</option><option value="revision_guide">Revision guides</option><option value="syllabus">Syllabuses</option><option value="other">Other</option></select></label>
        <label>Institution<input id="evInstitution" placeholder="University / school / exam board"></label>
        <label>Programme / class<input id="evProgramme" placeholder="BTech IT, SHS, JHS..."></label>
        <label>Level<select id="evLevel"><option value="">All levels</option><option>Level 100</option><option>Level 200</option><option>Level 300</option><option>Level 400</option></select></label>
        <label>Academic year<input id="evYear" placeholder="2025/2026"></label>
      </div>
      <div class="ev-actions"><button id="evFind">Search archive</button><button id="evAskArchive" class="secondary" type="button">Search wider with AI tutor</button><button id="evReset" class="secondary">Clear filters</button></div>
      <div id="evArchiveStatus" class="ev-status" aria-live="polite"></div>
      <div id="evResults" class="ev-results"><div class="ev-empty">Search the archive to find approved papers and learning materials.</div></div>
      <p class="ev-small">Only approved resources appear in the shared archive. Student submissions remain private to the uploader until reviewed.</p>
    </section>
    <section class="ev-panel hidden" data-panel="finder">
      <div class="eyebrow">LIVE WEB DISCOVERY · SOURCE-LINKED RESULTS</div>
      <h3>Search past examination papers across institutions</h3>
      <p>Search for a real paper by institution, course code, subject, programme or year. EduVault searches public sources, extracts readable page/PDF text, and opens the study material inside the app. Source identity and sharing permissions still need verification.</p>
      <div class="ev-grid">
        <label>What are you looking for?<input id="evWebSearch" maxlength="180" placeholder="e.g. BIT 115 Critical Thinking past questions"></label>
        <label>Institution<input id="evWebInstitution" maxlength="120" placeholder="e.g. Tamale Technical University"></label>
        <label>Course / course code<input id="evWebCourse" maxlength="120" placeholder="e.g. BIT 115"></label>
        <label>Programme<input id="evWebProgramme" maxlength="100" placeholder="e.g. BTech Information Technology"></label>
        <label>Level<input id="evWebLevel" maxlength="40" placeholder="e.g. Level 100"></label>
        <label>Academic year<input id="evWebYear" maxlength="20" placeholder="e.g. 2025/2026"></label>
      </div>
      <div class="ev-actions"><button id="evWebFind" type="button">Search the web</button><button id="evWebClear" class="secondary" type="button">Clear</button></div>
      <div id="evWebStatus" class="ev-status" aria-live="polite"></div>
      <div id="evWebResults" class="ev-results"><div class="ev-empty">Enter a course or institution to discover source-linked papers.</div></div>
      <div class="notice" style="margin-top:14px">Authenticity safeguard: a search result is not automatically an authentic past question. EduVault will not label a result verified, download a restricted paper, or republish a document without institutional/source checks and permission.</div>
    </section>
    <section class="ev-panel hidden" data-panel="sources">
      <div class="eyebrow">GHANA · OFFICIAL INSTITUTIONAL SOURCES</div>
      <h3>Find authentic examination papers</h3>
      <p>Open a university library's own past-question service or online resources. Access may require your student or staff account. AnywherePC does not bypass institutional logins or copy restricted papers.</p>
      <div class="ev-results">
        <article class="ev-card"><h4>Tamale Technical University (TaTU)</h4><div class="ev-meta">Official library and online resources. The public pages list library services and subscribed/open academic databases; they do not currently confirm a public past-paper download collection.</div><div class="ev-actions"><a class="pill online" href="https://tatu.edu.gh/library/" target="_blank" rel="noopener noreferrer">TaTU Library</a><a class="pill online" href="https://tatu.edu.gh/online-resources/" target="_blank" rel="noopener noreferrer">Online Resources</a></div></article>
        <article class="ev-card"><h4>University of Ghana</h4><div class="ev-meta">Official Balme Library Past Examination Questions search portal.</div><div class="ev-actions"><a class="pill online" href="https://balme.ug.edu.gh/past.exampapers/" target="_blank" rel="noopener noreferrer">Search past questions</a></div></article>
        <article class="ev-card"><h4>Ghana Communication Technology University (GCTU)</h4><div class="ev-meta">Official GCTU Library page links to its Past Questions service. Institutional access may be required.</div><div class="ev-actions"><a class="pill online" href="https://library.gctu.edu.gh/past-questions/" target="_blank" rel="noopener noreferrer">GCTU Past Questions</a></div></article>
        <article class="ev-card"><h4>Accra Technical University (ATU)</h4><div class="ev-meta">Official ATU Library Past Exam Papers Access service.</div><div class="ev-actions"><a class="pill online" href="https://atu.edu.gh/library-past-exam-papers-access/" target="_blank" rel="noopener noreferrer">ATU Past Exam Papers</a></div></article>
        <article class="ev-card"><h4>Kumasi Technical University (KsTU)</h4><div class="ev-meta">Official library resources page lists E-Passco, its electronic past-questions collection.</div><div class="ev-actions"><a class="pill online" href="https://www.ktu.edu.gh/library/resources" target="_blank" rel="noopener noreferrer">KsTU Library Resources</a></div></article>
        <article class="ev-card"><h4>University of Cape Coast (UCC)</h4><div class="ev-meta">Sam Jonah Library confirms past examination questions in print and electronic formats. The PASCO portal requires a MyUCC sign-in.</div><div class="ev-actions"><a class="pill online" href="https://pasco.ucc.edu.gh/login" target="_blank" rel="noopener noreferrer">UCC PASCO sign-in</a><a class="pill online" href="https://library.ucc.edu.gh/collections" target="_blank" rel="noopener noreferrer">Library collections</a></div></article>
        <article class="ev-card"><h4>Ho Technical University (HTU)</h4><div class="ev-meta">Official Nunya Library describes its past-examination-question collection in print and electronic formats.</div><div class="ev-actions"><a class="pill online" href="https://library.htu.edu.gh/collections-2/" target="_blank" rel="noopener noreferrer">HTU Library Collections</a></div></article>
        <article class="ev-card"><h4>Kwame Nkrumah University of Science and Technology (KNUST)</h4><div class="ev-meta">Official university library portal. Check its current services and access requirements.</div><div class="ev-actions"><a class="pill online" href="https://library.knust.edu.gh/" target="_blank" rel="noopener noreferrer">KNUST Library</a></div></article>
      </div>
      <div class="notice" style="margin-top:14px">Verification rule: a link to a university library is not itself proof that a particular paper is available. Only papers independently checked and authorised for sharing will receive the EduVault Verified label.</div>
      <div class="ev-panel" style="margin-top:14px"><div class="eyebrow">GHANA · TEACHER EDUCATION DIRECTORY</div><h3>Colleges of Education</h3><p>Choose a college to search for its past questions, course papers and study resources. The directory includes public and private colleges; listing does not mean a public paper is available.</p><input id="evCollegeFilter" type="search" placeholder="Filter colleges by name"><div id="evCollegeDirectory" class="ev-actions" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px"><button type="button" class="secondary ev-college-pick" data-college="Abetifi Presbyterian College of Education">Abetifi Presbyterian College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Accra College of Education">Accra College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Ada College of Education">Ada College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Agogo Presbyterian College of Education">Agogo Presbyterian College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Akatsi College of Education">Akatsi College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Akrokerri College of Education">Akrokerri College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Al-Faruq College of Education">Al-Faruq College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Atebubu College of Education">Atebubu College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Bagabaga College of Education">Bagabaga College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Berekum College of Education">Berekum College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Bia Lamplighter College of Education">Bia Lamplighter College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Christ the Teacher College of Education">Christ the Teacher College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Dambai College of Education">Dambai College of Education</button><button type="button" class="secondary ev-college-pick" data-college="E.P. College of Education, Amedzofe">E.P. College of Education, Amedzofe</button><button type="button" class="secondary ev-college-pick" data-college="E.P. College of Education, Bimbilla">E.P. College of Education, Bimbilla</button><button type="button" class="secondary ev-college-pick" data-college="Enchi College of Education">Enchi College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Foso College of Education">Foso College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Gambaga College of Education">Gambaga College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Gbewaa College of Education">Gbewaa College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Ghana Muslim Mission College of Education">Ghana Muslim Mission College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Holy Child College of Education">Holy Child College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Holy Spirit College of Education">Holy Spirit College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Jasikan College of Education">Jasikan College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Kibi Presbyterian College of Education">Kibi Presbyterian College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Komenda College of Education">Komenda College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Mampong Technical College of Education">Mampong Technical College of Education</button><button type="button" class="secondary ev-college-pick" data-college="McCoy College of Education">McCoy College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Methodist College of Education">Methodist College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Mount Mary College of Education">Mount Mary College of Education</button><button type="button" class="secondary ev-college-pick" data-college="N.J. Ahmadiyya College of Education">N.J. Ahmadiyya College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Nsawkaw College of Education">Nsawkaw College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Nusrat Jahan Ahmadiyya College of Education">Nusrat Jahan Ahmadiyya College of Education</button><button type="button" class="secondary ev-college-pick" data-college="OLA College of Education">OLA College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Offinso College of Education">Offinso College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Peki College of Education">Peki College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Presbyterian College of Education, Akropong">Presbyterian College of Education, Akropong</button><button type="button" class="secondary ev-college-pick" data-college="Presbyterian Women's College of Education, Aburi">Presbyterian Women's College of Education, Aburi</button><button type="button" class="secondary ev-college-pick" data-college="S.D.A. College of Education, Agona">S.D.A. College of Education, Agona</button><button type="button" class="secondary ev-college-pick" data-college="S.D.A. College of Education, Asokore">S.D.A. College of Education, Asokore</button><button type="button" class="secondary ev-college-pick" data-college="S.D.A. College of Education, Koforidua">S.D.A. College of Education, Koforidua</button><button type="button" class="secondary ev-college-pick" data-college="Savannah College of Education">Savannah College of Education</button><button type="button" class="secondary ev-college-pick" data-college="St. Ambrose College of Education">St. Ambrose College of Education</button><button type="button" class="secondary ev-college-pick" data-college="St. Francis College of Education">St. Francis College of Education</button><button type="button" class="secondary ev-college-pick" data-college="St. John Bosco College of Education">St. John Bosco College of Education</button><button type="button" class="secondary ev-college-pick" data-college="St. Joseph's College of Education">St. Joseph's College of Education</button><button type="button" class="secondary ev-college-pick" data-college="St. Louis College of Education">St. Louis College of Education</button><button type="button" class="secondary ev-college-pick" data-college="St. Monica's College of Education">St. Monica's College of Education</button><button type="button" class="secondary ev-college-pick" data-college="St. Teresa's College of Education">St. Teresa's College of Education</button><button type="button" class="secondary ev-college-pick" data-college="St. Vincent College of Education">St. Vincent College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Tamale College of Education">Tamale College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Tumu College of Education">Tumu College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Wesley College of Education">Wesley College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Wiawso College of Education">Wiawso College of Education</button><button type="button" class="secondary ev-college-pick" data-college="Zion College of Education">Zion College of Education</button></div><p class="ev-small">Directory based on Ghana Ministry of Education 2026 Budget Estimates and college affiliation/admissions references. Confirm current accreditation with GTEC.</p></div>
    </section>
    <section class="ev-panel hidden" data-panel="tutor">
      <div class="eyebrow">ONLINE AI WHEN CONFIGURED · FREE OFFLINE STUDY MODE ALWAYS AVAILABLE</div>
      <h3>Ask anything. Learn at your level.</h3>
      <p>Ask about mathematics, science, programming, technology, business, writing or general knowledge. Request examples, worked solutions, quizzes or simpler explanations.</p>
      <div class="ev-context"><div class="ev-context-title">Academic context · personalise your answer</div><div class="ev-grid">
        <label>Country<input id="evTutorCountry" value="Ghana" placeholder="e.g. Ghana"></label><label>University / institution<input id="evTutorUniversity" placeholder="e.g. Tamale Technical University"></label><label>Programme<input id="evTutorProgramme" placeholder="e.g. BTech Information Technology"></label><label>Level<select id="evTutorLevel"><option value="">Select level</option><option>Level 100</option><option>Level 200</option><option>Level 300</option><option>Level 400</option></select></label><label>Course<input id="evTutorCourse" placeholder="e.g. Principles of Programming"></label><label>Academic year<input id="evTutorYear" placeholder="e.g. 2026/2027"></label>
      </div></div>
      <div class="ev-panel" style="margin-top:12px">
        <label for="evHistorySearch">Find a previous conversation</label>
        <input id="evHistorySearch" type="search" placeholder="Search your saved tutor conversations">
        <div id="evHistoryList" class="ev-results" aria-live="polite"><div class="ev-empty">Your saved conversations will appear here.</div></div>
      </div>
      <div id="evChat" class="ev-chat" aria-live="polite"><div class="ev-msg assistant">Hello! I'm your EduVault AI Tutor. What would you like to learn today?</div></div>
      <label for="evQuestion">Message EduVault</label><textarea id="evQuestion" maxlength="8000" aria-label="Message EduVault AI Tutor" placeholder="Message EduVault… (Enter to send · Shift + Enter for a new line)"></textarea>
      <div class="ev-actions"><button id="evAsk" type="button">Send ➤</button><button id="evClearChat" class="secondary" type="button">New chat</button></div>
      <div id="evTutorStatus" class="ev-status" aria-live="polite"></div>
      <p class="ev-small">AI answers can make mistakes. Verify important academic facts with your lecturer or official course materials. AI-generated practice is never labelled as a genuine past paper.</p>
    </section>
    <section class="ev-panel hidden" data-panel="contribute">
      <h3>Share a permitted learning resource</h3>
      <p>Help students at your institution by contributing examination papers or study materials you are authorised to share. Every submission is checked before appearing publicly.</p>
      <label>Resource title<input id="evTitle" maxlength="240" placeholder="Principles of Programming — End of Semester"></label>
      <div class="ev-grid">
        <label>Institution<input id="evSubmitInstitution" required placeholder="Tamale Technical University"></label>
        <label>Country<input id="evSubmitCountry" value="Ghana" placeholder="Country"></label>
        <label>Institution type<select id="evInstitutionType"><option>University</option><option>Technical University</option><option>Nursing College</option><option>College of Education</option><option>Teacher Training College</option><option>General College</option><option>Nursing / Midwifery / Health Training College</option><option>College of Agriculture</option><option>Senior High School</option><option>Junior High School</option><option>Exam Board</option><option>Other</option></select></label>
        <label>Programme / class<input id="evSubmitProgramme" placeholder="BTech Information Technology"></label>
        <label>Level<select id="evSubmitLevel"><option value="">Select level</option><option>Level 100</option><option>Level 200</option><option>Level 300</option><option>Level 400</option><option>Other / not applicable</option></select></label>
        <label>Subject / course<input id="evSubmitSubject" placeholder="Principles of Programming"></label>
        <label>Course code<input id="evCourseCode" placeholder="BIT 113"></label>
        <label>Academic year<input id="evSubmitYear" placeholder="2025/2026"></label>
        <label>Semester<select id="evSemester"><option value="">Not specified</option><option>First semester</option><option>Second semester</option><option>Annual</option></select></label>
        <label>Examination type<select id="evExamType"><option value="">Not specified</option><option>Mid-semester</option><option>End-of-semester</option><option>Resit</option><option>Mock</option><option>BECE</option><option>WASSCE</option><option>Other</option></select></label>
        <label>Resource category<select id="evSubmitType"><option value="past_question">Past question</option><option value="lecture_note">Lecture note</option><option value="textbook">Textbook</option><option value="revision_guide">Revision guide</option><option value="syllabus">Syllabus</option><option value="other">Other</option></select></label>
      </div>
      <label>Description<textarea id="evDescription" maxlength="1200" placeholder="Any useful details about this resource..."></textarea></label>
      <label>Source URL (optional)<input id="evSourceUrl" type="url" placeholder="https://institution.edu/..."></label>
      <label>Upload PDF, Word, PowerPoint or image (max 30 MB)<input id="evFile" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,image/jpeg,image/png"></label>
      <label style="display:flex;gap:9px;align-items:flex-start"><input id="evRights" type="checkbox" style="width:auto;min-height:0;margin:3px 0 0"><span>I have permission to share this resource, and it does not contain a leaked, confidential or currently restricted examination.</span></label>
      <div class="ev-actions"><button id="evSubmit">Submit for review</button></div>
      <div id="evSubmitStatus" class="ev-status" aria-live="polite"></div>
    </section>
  </div>`;
  const dashboard = document.getElementById("dashboard");
  dashboard.appendChild(root);

  const status = id => $(root,id);
  let chat = [], conversations = [], activeConversationId = null, historyStorageKey = null, historyUserId = null;
  const getAuthenticatedAccessToken = async () => {
    let { data: { session }, error } = await client.auth.getSession();
    if (error) throw error;
    if (!session?.access_token) {
      const refreshed = await client.auth.refreshSession();
      if (refreshed.error) throw refreshed.error;
      session = refreshed.data?.session;
    }
    if (!session?.access_token) throw new Error("Your sign-in session has expired. Please sign in again.");
    return session.access_token;
  };
  const userNow = async () => {
    const {data:{user},error} = await client.auth.getUser();
    if (error) throw error;
    if (!user) throw new Error("Your session has expired. Sign in again.");
    return user;
  };
  function setTab(name) {
    root.querySelectorAll("[data-tab]").forEach(b=>b.classList.toggle("active",b.dataset.tab===name));
    root.querySelectorAll("[data-panel]").forEach(p=>p.classList.toggle("hidden",p.dataset.panel!==name));
    if(name==="archive") searchArchive();
  }
  root.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>setTab(b.dataset.tab)));

  function resourceCard(row) {
    const meta=[row.institution,row.country,row.institution_type,row.programme,row.level,row.subject,row.course_code,row.academic_year,row.semester,row.exam_type].filter(Boolean).join(" · ");
    const card=document.createElement("article"); card.className="ev-card";
    const title=document.createElement("h4"); title.textContent=row.title;
    const info=document.createElement("div"); info.className="ev-meta"; info.textContent=meta || row.resource_type;
    const desc=document.createElement("p"); desc.textContent=row.description || "";
    const actions=document.createElement("div"); actions.className="ev-actions";
    if(row.storage_path){
      const dl=document.createElement("button");dl.textContent="Download resource";
      dl.onclick=async()=>{dl.disabled=true;try{const {data,error}=await client.storage.from(BUCKET).download(row.storage_path);if(error)throw error;const u=URL.createObjectURL(data),a=document.createElement("a");a.href=u;a.download=row.title.replace(/[^a-z0-9._-]+/gi,"_")+(row.mime_type==="application/pdf"?".pdf":"");a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);}catch(e){status("evArchiveStatus").textContent=e.message;}finally{dl.disabled=false;}};
      actions.appendChild(dl);
    }
    if(row.source_url){const a=document.createElement("a");a.href=row.source_url;a.target="_blank";a.rel="noopener noreferrer";a.className="pill online";a.textContent="Open source";a.style.textDecoration="none";actions.appendChild(a);}
    card.append(title,info,desc,actions);return card;
  }
  const normaliseSearch = value => String(value||"").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu,"").replace(/[^a-z0-9]+/g," ").trim();
  const editDistance = (a,b) => {if(Math.abs(a.length-b.length)>2)return 99;let prev=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){const cur=[i];for(let j=1;j<=b.length;j++)cur[j]=Math.min(cur[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));prev=cur;}return prev[b.length];};
  function resourceRelevance(row, queryTerms){
    const values=[row.title,row.institution,row.country,row.institution_type,row.subject,row.course_code,row.programme,row.level,row.academic_year,row.semester,row.exam_type,row.resource_type,row.description].filter(Boolean);
    let hay=normaliseSearch(values.join(" "));
    const aliases={"tatu":"tamale technical university","tamale":"tatu","kstu":"kumasi technical university","kumasi":"kstu","btech":"bachelor technology","it":"information technology","ict":"information communication technology"};
    let score=0,matched=0;
    const words=hay.split(" ");
    for(const term of queryTerms){
      const alternatives=[term,aliases[term]].filter(Boolean);
      let best=99,exact=false;
      for(const candidate of alternatives){
        if(hay.includes(candidate)){exact=true;break;}
        for(const w of words){if(w.length>=Math.max(3,candidate.length-2))best=Math.min(best,editDistance(candidate,w));}
      }
      if(exact){score+=4;matched++;continue;}
      if(best<=1){score+=2;matched++;}else if(best===2&&term.length>=7){score+=1;matched++;}
    }
    return {score,matched};
  }
  async function searchArchive(){
    status("evArchiveStatus").textContent="Searching the approved archive and checking flexible matches...";
    status("evResults").replaceChildren();
    try{
      await userNow();
      const term=status("evSearch").value.trim();
      const hints=[term,status("evCountry").value,status("evInstitution").value,status("evProgramme").value,status("evLevel").value,status("evYear").value].filter(Boolean).join(" ");
      const tokens=[...new Set(normaliseSearch(hints).split(" ").filter(t=>t.length>1))].slice(0,18);
      let q=client.from("edu_resources").select("id,title,institution,country,institution_type,programme,level,course_code,subject,academic_year,semester,exam_type,resource_type,description,source_url,storage_path,mime_type,created_at").eq("status","approved").order("created_at",{ascending:false}).limit(1000);
      const {data,error}=await q;if(error)throw error;
      const selectedLevel=status("evLevel").value;
      const selectedLevelNumber=(selectedLevel.match(/\d+/)||[])[0];
      const selectedType=status("evType").value;
      let rows=data||[];
      if(selectedLevelNumber) rows=rows.filter(row=>new RegExp("\\b"+selectedLevelNumber+"\\b").test(String(row.level||"")));
      if(selectedType) rows=rows.filter(row=>row.resource_type===selectedType);
      if(!rows.length){
        status("evResults").innerHTML='<div class="ev-empty">There are no approved papers in the shared archive yet. Try the AI tutor’s wider web search, or contribute a paper you are authorised to share.</div>';
        status("evArchiveStatus").textContent="No approved archive records are available yet.";
        return;
      }
      const ranked=rows.map(row=>({row,...resourceRelevance(row,tokens)})).filter(x=>!tokens.length||x.matched>0).sort((a,b)=>b.score-a.score||new Date(b.row.created_at)-new Date(a.row.created_at));
      const shown=ranked.slice(0,100);
      if(!shown.length){
        status("evResults").innerHTML='<div class="ev-empty">No close match was found in the local archive. We kept your search terms flexible. Try the wider AI web search to look for related university papers and course materials.</div>';
      }else shown.forEach(item=>status("evResults").appendChild(resourceCard(item.row)));
      status("evArchiveStatus").textContent=shown.length+" likely match(es) from "+rows.length+" approved resource(s). Search ignores word order and tolerates small spelling differences.";
    }catch(e){status("evArchiveStatus").textContent="Archive search failed: "+e.message;status("evResults").innerHTML='<div class="ev-empty">The archive is temporarily unavailable. You can still try the AI tutor after it reconnects.</div>';}
  }
  status("evFind").onclick=searchArchive;
  status("evAskArchive").onclick=()=>{
    const context=[["Country",status("evCountry").value],["Institution",status("evInstitution").value],["Programme",status("evProgramme").value],["Level",status("evLevel").value],["Academic year",status("evYear").value],["Search terms",status("evSearch").value]].filter(([,v])=>String(v||"").trim()).map(([k,v])=>k+": "+v).join("; ");
    setTab("tutor");
    status("evQuestion").value="Search the web for genuine, publicly available past examination questions and official or institution-hosted study materials related to: "+(context||"my course")+". Correct spelling, abbreviations and the order of the details if needed. Prefer official university sources. If no genuine paper is verifiable, say so clearly, then teach the topic and create clearly labelled practice questions.";
    status("evQuestion").focus();
  };
  status("evSearch").addEventListener("keydown",e=>{if(e.key==="Enter")searchArchive();});
  status("evReset").onclick=()=>{["evSearch","evInstitution","evProgramme","evYear"].forEach(id=>status(id).value="");status("evCountry").value="";status("evLevel").value="";status("evType").value="";searchArchive();};

  async function searchLivePapers(){
    const button=status("evWebFind"),out=status("evWebStatus"),results=status("evWebResults");
    button.disabled=true;out.textContent="Searching live sources…";results.replaceChildren();
    try{
      await userNow();
      const accessToken=await getAuthenticatedAccessToken();
      const body={
        search:status("evWebSearch").value.trim(),
        institution:status("evWebInstitution").value.trim(),
        course:status("evWebCourse").value.trim(),
        programme:status("evWebProgramme").value.trim(),
        level:status("evWebLevel").value.trim(),
        year:status("evWebYear").value.trim()
      };
      const {data,error}=await client.functions.invoke("edu-paper-search",{body,headers:{Authorization:"Bearer "+accessToken}});
      if(error)throw error;
      if(data?.error)throw new Error(data.error);
      const rows=Array.isArray(data?.results)?data.results:[];
      if(!rows.length){const msg=data?.note||"No matching past-question source was found for this institution. EduVault will not substitute another school or show unrelated papers.";const box=document.createElement("div");box.className="ev-empty";box.textContent=msg+" You can try a course code or contribute an authorised paper.";results.appendChild(box);out.textContent="No institution-matched past-question sources found.";return;}
      rows.forEach(row=>{
        const card=document.createElement("article");card.className="ev-card";
        const title=document.createElement("h4");title.textContent=row.title||"Untitled source";
        const meta=document.createElement("div");meta.className="ev-meta";meta.textContent=[row.sourceClass||row.domain,row.isPdf?"PDF candidate":"Web page",row.domain,"Relevance score: "+(row.relevanceScore??"—")].filter(Boolean).join(" · ");
        const desc=document.createElement("p");desc.textContent=row.description||"No search description was supplied.";
        const badge=document.createElement("div");badge.className="ev-small";badge.textContent="UNVERIFIED · "+(Array.isArray(row.matchReasons)&&row.matchReasons.length?row.matchReasons.join(" · "):"Check source and sharing rights")+" · Confirm authenticity and permissions.";
        const actions=document.createElement("div");actions.className="ev-actions";
        const a=document.createElement("a");a.href=row.url;a.target="_blank";a.rel="noopener noreferrer";a.className="pill online";a.textContent="Open source / attribution";a.style.textDecoration="none";
        if(row.readableCandidate!==false){const read=document.createElement("button");read.type="button";read.textContent="Read in EduVault";read.onclick=()=>readSourceInVault({...row,institution:body.institution},read);actions.append(read);}
        else {const note=document.createElement("span");note.className="ev-small";note.textContent="This platform may require sign-in; in-app extraction is not offered.";actions.append(note);}
        actions.append(a);card.append(title,meta,desc,badge,actions);results.appendChild(card);
      });
      out.textContent=rows.length+" institution-matched past-question source(s) found for "+(body.institution||"your search")+". "+(data.note||"Verify each paper before use.");
    }catch(e){out.textContent="Live search unavailable: "+(e.message||"Please try again.");results.innerHTML='<div class="ev-empty">Your approved EduVault archive and official library links are still available.</div>';}
    finally{button.disabled=false;}
  }
  const reader=document.createElement("section");
  reader.className="ev-panel";
  reader.hidden=true;
  reader.style.marginTop="16px";
  let currentExtractedPaper=null;
  let currentPaperSource=null;
  reader.innerHTML='<div class="ev-head"><div><div class="eyebrow">EDUVAULT DOCUMENT READER</div><h3 id="evReaderTitle">Extracted study material</h3><p id="evReaderMeta" class="ev-small"></p></div><button id="evReaderClose" type="button" class="secondary">Close reader</button></div><div id="evReaderStatus" class="ev-status" aria-live="polite"></div><div id="evRelatedSources" class="ev-panel" style="margin:10px 0" hidden><div class="eyebrow">RELATED INSTITUTION PAGES</div><div id="evRelatedSourceList" class="ev-actions"></div></div><pre id="evReaderText" style="white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.75;font:inherit;max-height:70vh;overflow:auto;background:#071526;border:1px solid #344966;border-radius:12px;padding:16px"></pre><div id="evSolverPanel" class="ev-panel" style="margin-top:14px" hidden><div class="eyebrow">AI QUESTION SOLVER</div><h3>Understand and solve this paper</h3><p class="ev-small">EduVault will identify visible questions, preserve their numbering, explain the working and prepare a downloadable answer sheet. AI-generated answers are study support, not an official marking scheme.</p><label>Optional: specify the question numbers or instructions<textarea id="evPaperFocus" placeholder="Leave blank to identify and solve the questions found in the extracted text. Or enter: Solve Questions 1–5 only." style="min-height:75px"></textarea></label><div class="ev-actions"><button id="evSolvePaper" type="button">Identify questions & solve</button><button id="evDownloadAnswers" type="button" class="secondary" disabled>Download answer sheet</button></div><div id="evSolveStatus" class="ev-status" aria-live="polite"></div><div id="evSolvedAnswers" class="ev-msg assistant" style="display:none;max-width:100%;width:100%;white-space:normal"></div></div><p class="ev-small">Extracted text is shown inside EduVault for study and attribution. The original source remains linked; access restrictions are not bypassed. Content may be incomplete if the source is scanned, blocked or poorly formatted.</p>';
  status("evWebResults").after(reader);
  status("evReaderClose").onclick=()=>{reader.hidden=true;};
  status("evSolverPanel").hidden=true;
  async function solveExtractedPaper(){
    const button=status("evSolvePaper"),download=status("evDownloadAnswers"),out=status("evSolveStatus"),result=status("evSolvedAnswers");
    if(!currentExtractedPaper){out.textContent="Read and extract a source before solving it.";return;}
    button.disabled=true;download.disabled=true;out.textContent="Identifying questions and preparing worked solutions…";result.style.display="none";result.textContent="";
    try{
      await userNow();
      const accessToken=await getAuthenticatedAccessToken();
      const focus=status("evPaperFocus").value.trim();
      const prompt="You are AnywherePC EduVault's examination-question tutor. Analyse the extracted educational material below. "+(focus?"Student instruction: "+focus+". ":"If no question range is specified, identify all clearly visible examination questions in the supplied extract, but do not invent missing questions. ")+
      "First list the question numbers and briefly restate each question so the learner can confirm what was detected. Then solve the requested questions in their original order. Show complete step-by-step reasoning, formulas, substitutions, calculations, units, code or diagrams described in words where relevant. Explain concepts at an undergraduate/student level. Give a clearly marked final answer for each part. If the extract is incomplete, ambiguous, unreadable or lacks required data, say exactly what is missing and do not guess. Distinguish your solutions from an official marking scheme. Do not reproduce the entire source paper; use only short question references needed to identify what is being answered. Finish with a concise revision summary and label the work 'AI-generated study solutions — not an official marking scheme'.\n\nSOURCE TITLE: "+(currentPaperSource?.title||"Extracted study material")+"\nSOURCE DOMAIN: "+(currentPaperSource?.domain||"Unknown")+"\nSOURCE URL: "+(currentPaperSource?.url||"Not available")+"\n\nEXTRACTED TEXT (may be partial):\n"+currentExtractedPaper.slice(0,12500);
      const {data,error}=await client.functions.invoke("edu-ai-tutor",{body:{mode:"paper_solve",messages:[{role:"user",content:prompt}]},headers:{Authorization:"Bearer "+accessToken}});
      if(error)throw error;
      if(data?.error)throw new Error(data.error);
      if(!data?.answer)throw new Error("The AI tutor returned no worked solutions.");
      const answer=data.answer.trim();
      result.textContent=answer;result.innerHTML=formatTutorText(answer);result.style.display="block";
      const noQuestions=/(?:there (?:are|were) no|no (?:actual )?(?:academic )?(?:examination )?questions? (?:were|are) (?:identified|found|present|provided)|does not contain (?:any )?(?:actual )?(?:academic )?(?:examination )?questions?|rather than (?:an? )?(?:actual )?(?:examination )?paper containing questions|not an actual examination paper|no question numbers can be identified|no step-by-step solutions can be generated|appears to be (?:a )?(?:directory|index|landing page)|directory index or landing page)/i.test(answer);
      if(noQuestions){download.disabled=true;out.textContent="This source is an index or directory, not an examination paper. Use a related institution page above or choose a source containing actual questions.";result.dataset.answer="";}
      else {result.dataset.answer=answer;result.dataset.title=(currentPaperSource?.title||"EduVault answer sheet");download.disabled=false;out.textContent="Solutions ready. Review the detected question list and worked answers before downloading.";}
      result.scrollIntoView({behavior:"smooth",block:"start"});
    }catch(e){
      let message=e?.message||"Unknown error";
      try{if(e?.context?.clone){const detail=await e.context.clone().json();message=detail?.error||message;}}catch(_){}
      out.textContent="Could not solve this paper: "+message+". Your extracted paper is still available above.";
    }finally{button.disabled=false;}
  }
  status("evSolvePaper").onclick=solveExtractedPaper;
  status("evDownloadAnswers").onclick=()=>{
    const answer=status("evSolvedAnswers").dataset.answer;
    if(!answer)return;
    const title=status("evSolvedAnswers").dataset.title||"EduVault answer sheet";
    const safe=value=>String(value||"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
    const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+safe(title)+' — Answer Sheet</title><style>body{font:16px/1.65 Arial,sans-serif;max-width:850px;margin:36px auto;padding:0 22px;color:#17212b}h1{font-size:25px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit} .note{color:#555;border-bottom:1px solid #ccc;padding-bottom:14px}@media print{body{margin:15mm;max-width:none}}</style></head><body><h1>'+safe(title)+' — Worked Answer Sheet</h1><p class="note">AI-generated study solutions. Not an official marking scheme. Verify the original source, question wording and academic requirements.</p><p>Source: '+safe(currentPaperSource?.domain||"Unknown")+(currentPaperSource?.url?" · "+safe(currentPaperSource.url):"")+'</p><pre>'+safe(answer)+'</pre><script>window.onload=()=>{};<\/script></body></html>';
    const blob=new Blob([html],{type:"text/html;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="EduVault-Answer-Sheet.html";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
  };
  async function readSourceInVault(row,button,depth=0){
    button.disabled=true;button.textContent="Extracting…";
    reader.hidden=false;status("evReaderTitle").textContent=row.title||"Extracted study material";
    status("evReaderMeta").textContent=row.domain+" · Source not independently verified";
    status("evReaderText").textContent="";
    status("evReaderStatus").textContent="Retrieving the public page/PDF and extracting readable text…";
    try{
      await userNow();
      const accessToken=await getAuthenticatedAccessToken();
      const {data,error}=await client.functions.invoke("edu-paper-search",{body:{mode:"read",url:row.url,institution:row.institution||status("evWebInstitution").value.trim()},headers:{Authorization:"Bearer "+accessToken}});
      if(error)throw error;
      if(data?.error)throw new Error(data.error);
      if(!data?.content)throw new Error("No readable text was found on this source.");
      let links=Array.isArray(data.relatedSources)?data.relatedSources:[];
      const institution=(row.institution||status("evWebInstitution").value.trim()).toLowerCase();
      const terms=institution.split(/[^a-z0-9]+/).filter(t=>t.length>3&&!["college","education","university","technical","school","ghana"].includes(t));
      const directoryPage=!!data.directoryPage||/choose your institution|across universities and colleges|past questions across|university and college past questions|nursing and colleges of education/i.test(data.content);
      const archiveLandingPage=/papers are uploaded by registered admin contributors|availability of genuine examination papers varies|complete the one-time access fee|archive opens as soon as payment is confirmed|genuine past papers depend on administrator uploads/i.test(data.content);
      if(archiveLandingPage){
        currentExtractedPaper=null;currentPaperSource=null;status("evSolverPanel").hidden=true;
        status("evReaderStatus").textContent="This is the exact "+(row.institution||"institution")+" archive page, but it is an access/landing page—not an examination paper. The provider says genuine papers depend on administrator uploads and student access requires the displayed one-time fee. EduVault cannot access restricted papers without authorised access.";
        status("evReaderText").textContent=data.content;status("evRelatedSources").hidden=true;return;
      }
      // Fallback: derive exact-school links directly from extracted Markdown when the
      // edge function's relatedSources list is empty or incomplete.
      if(directoryPage&&terms.length){
        const discovered=[...data.content.matchAll(/\\[([^\\]]{3,180})\\]\\((https?:\\/\\/[^\\s)]+|\\/[^\\s)]*)\\)/g)].map(m=>{
          try{const u=new URL(m[2],row.url);return{title:m[1],url:u.toString(),domain:u.hostname};}catch{return null;}
        }).filter(Boolean);
        const merged=[...links,...discovered];
        links=merged.filter((link,index)=>merged.findIndex(x=>x.url===link.url)===index);
      }
      if(directoryPage&&depth<2){
        const exactLink=links.find(link=>{const hay=(link.title+" "+link.url).toLowerCase();return terms.length>0&&terms.every(term=>hay.includes(term))&&/past.?question|past.?paper|examination|question.?paper/i.test(hay);});
        if(exactLink){status("evReaderStatus").textContent="This source is a directory. EduVault found the exact "+(row.institution||"institution")+" page and is opening it inside the app…";return await readSourceInVault({title:exactLink.title,domain:exactLink.domain,url:exactLink.url,institution:row.institution||status("evWebInstitution").value.trim()},button,depth+1);}
        currentExtractedPaper=null;currentPaperSource=null;status("evSolverPanel").hidden=true;
        status("evReaderStatus").textContent="This is only a directory page. No exact school-specific paper page was found in its links, so EduVault will not generate a misleading answer sheet.";
        status("evReaderText").textContent=data.content;status("evRelatedSources").hidden=true;return;
      }
      currentExtractedPaper=data.content;
      const related=status("evRelatedSources"), relatedList=status("evRelatedSourceList");
      relatedList.replaceChildren();
      links.forEach(link=>{const b=document.createElement("button");b.type="button";b.className="secondary";b.textContent="Read: "+(link.title||"Related institution page");b.onclick=()=>readSourceInVault({title:link.title,domain:link.domain,url:link.url},b);relatedList.appendChild(b);});
      related.hidden=!links.length;
      status("evSolverPanel").hidden=false;
      currentPaperSource={title:row.title||data.title||"Extracted study material",domain:data.domain||row.domain,url:row.url};
      status("evSolveStatus").textContent="Ready. You can ask EduVault to identify and solve the extracted questions.";
      status("evSolvedAnswers").style.display="none";status("evSolvedAnswers").textContent="";status("evDownloadAnswers").disabled=true;
      status("evReaderText").textContent=data.content;
      status("evReaderMeta").textContent=(data.domain||row.domain)+" · "+(data.contentType||"Extracted text")+" · "+(data.truncated?"Preview limited for safe in-app reading":"Extracted preview");
      status("evReaderStatus").textContent="Content extracted. Check the source attribution and verify that this is the correct institution, course and examination year.";
      reader.scrollIntoView({behavior:"smooth",block:"start"});
    }catch(e){
      currentExtractedPaper=null;currentPaperSource=null;status("evSolverPanel").hidden=true;status("evRelatedSources").hidden=true;
      status("evReaderStatus").textContent="Could not extract this source: "+(e.message||"Try another result.");
      status("evReaderText").textContent="No study text was extracted, so the AI solver is disabled for this source. Try an openly accessible PDF or institutional page. EduVault does not bypass sign-in or access restrictions.";
    }finally{button.disabled=false;button.textContent="Read in EduVault";}
  }
  status("evWebFind").onclick=searchLivePapers;
  status("evWebSearch").addEventListener("keydown",e=>{if(e.key==="Enter")searchLivePapers();});
  status("evWebClear").onclick=()=>{["evWebSearch","evWebInstitution","evWebCourse","evWebProgramme","evWebLevel","evWebYear"].forEach(id=>status(id).value="");status("evWebStatus").textContent="";status("evWebResults").innerHTML='<div class="ev-empty">Enter a course or institution to discover source-linked papers.</div>';};
  const collegeDirectory=status("evCollegeDirectory"), collegeFilter=status("evCollegeFilter");
  collegeFilter?.addEventListener("input",()=>{const q=normaliseSearch(collegeFilter.value);collegeDirectory.querySelectorAll("[data-college]").forEach(button=>{button.hidden=!!q&&!normaliseSearch(button.dataset.college).includes(q);});});
  collegeDirectory?.addEventListener("click",event=>{const button=event.target.closest("[data-college]");if(!button)return;status("evWebInstitution").value=button.dataset.college;status("evWebSearch").value=button.dataset.college+" past examination questions";status("evWebCourse").value="";status("evWebProgramme").value="Bachelor of Education";status("evWebLevel").value="";status("evWebYear").value="";setTab("finder");searchLivePapers();});



  function formatTutorText(value){
    const inline=s=>esc(s)
      .replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>")
      .replace(/\*(.+?)\*/g,"<em>$1</em>")
      .replace(/\x60([^\x60]+)\x60/g,"<code>$1</code>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,'<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    const lines=String(value||"").split(/\r?\n/);
    let out="",paragraph=[],listType="";
    const flush=()=>{if(paragraph.length){out+="<p>"+paragraph.map(inline).join("<br>")+"</p>";paragraph=[];}};
    const closeList=()=>{if(listType){out+="</"+listType+">";listType="";}};
    for(const line of lines){
      const t=line.trim();if(!t){flush();closeList();continue;}
      const heading=t.match(/^(#{1,3})\s+(.+)/),bullet=t.match(/^[-•*]\s+(.+)/),numbered=t.match(/^\d+[.)]\s+(.+)/);
      if(heading){flush();closeList();const level=Math.min(4,heading[1].length+1);out+="<h"+level+">"+inline(heading[2])+"</h"+level+">";}
      else if(bullet||numbered){flush();const tag=numbered?"ol":"ul";if(listType!==tag){closeList();listType=tag;out+="<"+tag+">";}out+="<li>"+inline((bullet||numbered)[1])+"</li>";}
      else{closeList();paragraph.push(t);}
    }
    flush();closeList();return out||"<p>"+inline(value)+"</p>";
  }
  // Free, browser-only fallback. It is deliberately labelled as study support, not generative AI or a source of authentic past papers.
  function offlineStudyAnswer(question, context){
    const q=String(question||"").toLowerCase();
    const course=String(context||"").toLowerCase();
    const bit114=/bit\\s*114|digital logic|logic gate|boolean algebra|binary logic|combinational circuit|sequential circuit|number system|base conversion/.test(q+" "+course);
    if(bit114){
      return `## Free Offline Study Mode — BIT 114: Introduction to Digital Logic

Digital logic is the foundation of digital computers. It represents information using binary values (0 and 1), processes them with logic gates, and combines gates into useful circuits.

### Main topics
1. Number systems: binary, decimal, octal and hexadecimal.
2. Logic gates: AND, OR, NOT, NAND, NOR, XOR and XNOR.
3. Truth tables and Boolean expressions.
4. Boolean algebra and simplification.
5. Universal gates: NAND and NOR.
6. Combinational circuits: adders, multiplexers, decoders and encoders.
7. Sequential circuits: latches, flip-flops, counters and registers.

### Two-input truth table

| A | B | AND | OR | NAND | NOR | XOR | XNOR |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0 | 0 | 0 | 0 | 1 | 1 | 0 | 1 |
| 0 | 1 | 0 | 1 | 1 | 0 | 1 | 0 |
| 1 | 0 | 0 | 1 | 1 | 0 | 1 | 0 |
| 1 | 1 | 1 | 1 | 0 | 0 | 0 | 1 |

### Gate definitions
- AND (A·B): output 1 only when both inputs are 1.
- OR (A+B): output 1 when at least one input is 1.
- NOT (A′): reverses the input.
- NAND: NOT-AND; the inverse of AND.
- NOR: NOT-OR; the inverse of OR.
- XOR: output 1 when inputs differ.
- XNOR: output 1 when inputs are the same.

### Worked example
Let Y = A·B + A′. If A=0 and B=1:
1. A′=1.
2. A·B=0·1=0.
3. Y=0+1=**1**.

### Practice — AI-generated, not an authentic TaTU past question
A circuit has A=1 and B=0. Find the output of an OR gate followed by a NOT gate.

**Answer:** OR gives 1+0=1. NOT changes 1 to 0. Final output: **0**.

### Your past-paper search
This offline mode cannot verify a genuine Tamale Technical University BIT 114 2025/2026 past paper. The explanation and practice question are original study material, not an authentic examination paper. Online source search requires an active AI provider connection.`;
    }
    const bit115=/bit\s*115|critical thinking|logic|reasoning|argument|fallac|premise|conclusion|syllogism|validity|soundness/.test(q+" "+course);
    if(bit115){
      if(/fallac/.test(q)) return `## Free Offline Study Mode — BIT 115: Critical Thinking

A **fallacy** is an error in reasoning that makes an argument weak or misleading. A fallacy can sound persuasive while failing to provide good support for its conclusion.

### Common fallacies
1. **Ad hominem:** attacking the person instead of addressing the argument.
   Example: “Your view on the assignment is wrong because you are lazy.”
2. **Hasty generalisation:** drawing a broad conclusion from too few examples.
   Example: “Two students failed; therefore the whole class is weak.”
3. **Straw man:** changing someone's actual argument into an easier one to attack.
4. **False dilemma:** presenting only two choices when more options exist.
5. **Appeal to authority:** treating a claim as true only because an authority said it, without adequate evidence.
6. **Bandwagon:** claiming something is correct because many people believe it.
7. **Post hoc (false cause):** assuming that because one event happened before another, it caused it.

### How to identify a fallacy
- Identify the conclusion.
- Find the reason offered to support it.
- Ask whether the reason is relevant and sufficient.
- Check whether the speaker attacks a person, overgeneralises, assumes causation or hides other options.

### Practice — AI-generated, not an authentic TaTU past question
A student says: “Everyone in my group uses this answer, so it must be correct.” Identify the fallacy and explain why.
**Answer:** Bandwagon. Popularity alone does not prove that an answer is correct.

${"Try next: premises and conclusions, validity and soundness, deductive and inductive reasoning, or argument evaluation."}`;
      if(/premise|conclusion|argument/.test(q)) return `## Free Offline Study Mode — BIT 115: Critical Thinking

An **argument** is a set of statements in which one or more statements support another statement.

- **Premise:** a reason or evidence offered in support of a claim.
- **Conclusion:** the claim that the premises are intended to establish.
- **Indicator words:** “because”, “since”, and “for” often introduce premises; “therefore”, “thus”, and “so” often introduce conclusions. These words are clues, not absolute rules.

### Worked example
“All humans are mortal. Ama is human. Therefore, Ama is mortal.”

1. Premise 1: All humans are mortal.
2. Premise 2: Ama is human.
3. Conclusion: Ama is mortal.

### How to analyse an argument
1. Read the whole passage.
2. Ask what the writer wants you to accept.
3. Identify the reasons supporting that claim.
4. Check whether the reasons are relevant and sufficient.
5. Look for hidden assumptions or fallacies.

### Practice — AI-generated, not an authentic TaTU past question
“Students should attend lectures because regular attendance helps them understand course material.” Identify the conclusion and premise.
**Answer:** Conclusion: students should attend lectures. Premise: regular attendance helps them understand course material.`;
      if(/valid|sound|deduct/.test(q)) return `## Free Offline Study Mode — BIT 115: Critical Thinking

### Deductive reasoning
Deductive reasoning aims to make the conclusion follow necessarily from the premises. If the form is valid and the premises are true, the conclusion must be true.

**Example**
- All registered students have student IDs.
- Kojo is a registered student.
- Therefore, Kojo has a student ID.

### Validity
An argument is **valid** when it is impossible for all its premises to be true while its conclusion is false. Validity concerns the logical structure, not whether the premises are actually true.

### Soundness
A deductive argument is **sound** when it is valid and all its premises are true.

**Remember:** every sound argument is valid, but a valid argument is not necessarily sound.

### Practice — AI-generated, not an authentic TaTU past question
“All birds can fly. A penguin is a bird. Therefore, a penguin can fly.”
**Answer:** The structure is valid, but the argument is unsound because the first premise is false and penguins cannot fly.`;
      if(/induct/.test(q)) return `## Free Offline Study Mode — BIT 115: Critical Thinking

**Inductive reasoning** uses observations or examples to support a conclusion that is probable rather than logically guaranteed.

Example: “The buses I observed on this route arrived late this week; therefore, buses on this route are probably often late.”

### Strength of an inductive argument
An inductive argument is stronger when:
- The sample is large enough.
- The sample represents the wider group.
- Evidence is accurate and current.
- Alternative explanations are considered.

**Difference:** deductive reasoning aims at necessity; inductive reasoning aims at probability.

### Practice — AI-generated, not an authentic TaTU past question
A researcher interviews 8 students from one class and concludes that every student in the university prefers online lectures. What is the weakness?
**Answer:** The sample may be too small and unrepresentative to support a conclusion about the whole university.`;
      if(/syllog|logic|truth table|proposition/.test(q)) return `## Free Offline Study Mode — BIT 115: Logic

A **proposition** is a declarative statement that can be true or false.

A **syllogism** is a deductive argument commonly made up of two premises and a conclusion.

**Example**
- All programmers solve problems.
- Esi is a programmer.
- Therefore, Esi solves problems.

### Basic logical connectives
- NOT (¬P): reverses the truth value of P.
- AND (P ∧ Q): true only when both P and Q are true.
- OR (P ∨ Q): true when at least one of P or Q is true (inclusive OR).
- IF...THEN (P → Q): false only when P is true and Q is false.

### Practice — AI-generated, not an authentic TaTU past question
If P is true and Q is false, what is the value of P AND Q?
**Answer:** False, because an AND statement requires both parts to be true.`;
      return `## Free Offline Study Mode — BIT 115: Critical Thinking

Critical thinking is the disciplined process of analysing information, evaluating evidence, identifying assumptions and reaching reasoned conclusions.

### Core skills
1. **Interpretation:** understand what a statement or problem means.
2. **Analysis:** identify claims, reasons and relationships.
3. **Evaluation:** judge the quality and reliability of evidence.
4. **Inference:** draw a conclusion supported by available information.
5. **Explanation:** give clear reasons for your judgement.
6. **Self-correction:** recognise and correct errors in your own thinking.

### A practical method
- State the issue clearly.
- Separate facts from opinions.
- Identify assumptions.
- Check the source and quality of evidence.
- Consider alternative explanations.
- Reach a conclusion that does not go beyond the evidence.

### Practice — AI-generated, not an authentic TaTU past question
A social media post claims that a new study method guarantees every student a distinction. What should a critical thinker check?
**Answer:** The original study, sample size, research method, evidence, possible bias and whether the claim is exaggerated.

This is a general BIT 115 learning foundation, not a verified TaTU 2025/2026 syllabus or past paper. Ask a focused question or paste your lecturer's notes for a more precise explanation.`;
    }
    return `## Free Offline Study Mode

The online AI service is not configured, so this response is generated from a small built-in study guide rather than a live AI model or web search.

I can still help with structured learning, but I do not have enough built-in material to answer this topic reliably yet.

Please try one of these:
- Paste the exact question or a paragraph from your notes.
- Ask for a definition, worked example, revision outline or practice quiz.
- Choose a topic such as BIT 115 critical thinking, arguments, premises and conclusions, fallacies, validity, soundness, deductive reasoning or inductive reasoning.

**Important:** Any practice questions I provide in this offline mode are newly generated study exercises, not authentic TaTU past examination questions. I cannot verify current web sources while offline.`;
  }

  function addChat(role,text){
    const item=document.createElement("div");item.className="ev-msg "+role;
    if(role==="assistant")item.innerHTML=formatTutorText(text);else item.textContent=text;
    status("evChat").appendChild(item);status("evChat").scrollTop=status("evChat").scrollHeight;
  }
  function persistConversation(){
    if(!historyStorageKey || !activeConversationId || !chat.length)return;
    let item=conversations.find(x=>x.id===activeConversationId);
    if(!item){item={id:activeConversationId,createdAt:new Date().toISOString(),messages:[]};conversations.unshift(item);}
    item.messages=chat.slice(-200);item.updatedAt=new Date().toISOString();
    const first=item.messages.find(m=>m.role==="user");
    item.title=(first?.content||"New conversation").slice(0,90);
    conversations=conversations.slice(0,50);
    try{localStorage.setItem(historyStorageKey,JSON.stringify(conversations));}catch(e){status("evTutorStatus").textContent="Chat storage is full. Export or clear older conversations in this browser.";}
    renderConversationHistory(status("evHistorySearch").value);
    const savedItem=conversations.find(x=>x.id===activeConversationId);
    if(savedItem)syncConversationToCloud(savedItem);
  }
  async function syncConversationToCloud(item){
    if(!historyUserId || !item?.id || !item.messages?.length)return;
    const row={id:item.id,user_id:historyUserId,item_type:"edu_ai_conversation",title:item.title||"AI Tutor conversation",content:JSON.stringify(item.messages),updated_at:new Date().toISOString(),metadata:{kind:"edu_tutor_conversation",conversation_id:item.id,message_count:item.messages.length,updated_at:item.updatedAt||new Date().toISOString()}};
    const {error}=await client.from("device_sync_items").upsert(row,{onConflict:"id"});
    if(error)status("evTutorStatus").textContent="Saved on this device; cloud history sync is temporarily unavailable.";
  }
  function renderConversationHistory(query=""){
    const list=status("evHistoryList");list.innerHTML="";
    const needle=String(query||"").trim().toLowerCase();
    const matches=conversations.filter(item=>!needle || (item.title+" "+item.messages.map(m=>m.content).join(" ")).toLowerCase().includes(needle));
    if(!matches.length){list.innerHTML='<div class="ev-empty">No saved conversations match that search.</div>';return;}
    matches.forEach(item=>{
      const card=document.createElement("article");card.className="ev-card";
      const title=document.createElement("h4");title.textContent=item.title||"Untitled conversation";
      const meta=document.createElement("div");meta.className="ev-meta";meta.textContent=new Date(item.updatedAt||item.createdAt).toLocaleString()+" · "+item.messages.filter(m=>m.role==="user").length+" question(s)";
      const preview=document.createElement("p");const last=[...item.messages].reverse().find(m=>m.role==="assistant");preview.textContent=(last?.content||item.messages.at(-1)?.content||"").slice(0,180);
      const actions=document.createElement("div");actions.className="ev-actions";
      const open=document.createElement("button");open.textContent="Open conversation";open.onclick=()=>openSavedConversation(item.id);
      const remove=document.createElement("button");remove.className="secondary";remove.textContent="Delete";remove.onclick=async()=>{if(!confirm("Delete this saved AI conversation from your AnywherePC account?"))return;conversations=conversations.filter(x=>x.id!==item.id);localStorage.setItem(historyStorageKey,JSON.stringify(conversations));try{await client.from("device_sync_items").delete().eq("id",item.id).eq("user_id",historyUserId).eq("item_type","edu_ai_conversation");}catch(e){}if(activeConversationId===item.id){chat=[];activeConversationId=null;startNewConversation();}else renderConversationHistory(status("evHistorySearch").value);};
      actions.append(open,remove);card.append(title,meta,preview,actions);list.append(card);
    });
  }
  function renderActiveChat(){
    status("evChat").innerHTML="";
    if(!chat.length)addChat("assistant","Hello! I'm your EduVault AI Tutor. What would you like to learn today?");
    else chat.forEach(m=>addChat(m.role,m.content));
  }
  function openSavedConversation(id){
    const item=conversations.find(x=>x.id===id);if(!item)return;
    activeConversationId=item.id;chat=item.messages.map(m=>({role:m.role,content:m.content}));
    renderActiveChat();status("evTutorStatus").textContent="Previous conversation opened. Ask a follow-up to continue.";
  }
  window.apcOpenEduConversation=(id)=>{openSavedConversation(id);if(typeof window.apcNavigateTo==="function")window.apcNavigateTo("apcEduVault");status("evTutorStatus").textContent="Previous conversation opened from Activity Centre. Continue where you left off.";root.querySelector('[data-tab="tutor"]')?.click();root.scrollIntoView({behavior:"smooth",block:"start"});};
  function startNewConversation(){
    if(chat.length)persistConversation();
    chat=[];activeConversationId=(makeConversationId());
    status("evChat").innerHTML="";addChat("assistant","New conversation started. What would you like to learn?");
    status("evTutorStatus").textContent="";renderConversationHistory(status("evHistorySearch").value);
  }
  async function loadConversationHistory(){
    const user=await userNow();historyUserId=user.id;historyStorageKey="anywherepc_edu_chat_v1_"+user.id;
    try{const saved=JSON.parse(localStorage.getItem(historyStorageKey)||"[]");conversations=Array.isArray(saved)?saved.filter(x=>x&&Array.isArray(x.messages)):[];}catch(e){conversations=[];}
    try{
      const {data,error}=await client.from("device_sync_items").select("id,title,content,metadata,created_at,updated_at").eq("user_id",user.id).eq("item_type","edu_ai_conversation").order("updated_at",{ascending:false}).limit(50);
      if(error)throw error;
      for(const row of data||[]){
        if(row.metadata?.kind==="it_support_conversation")continue;
        let messages=[];try{messages=JSON.parse(row.content||"[]");}catch(e){}
        if(!Array.isArray(messages))continue;
        const id=row.metadata?.conversation_id||row.id;
        const remote={id,title:row.title||"AI Tutor conversation",messages,createdAt:row.created_at,updatedAt:row.updated_at};
        const index=conversations.findIndex(x=>x.id===id);
        if(index<0)conversations.push(remote);
        else if(new Date(remote.updatedAt||0)>new Date(conversations[index].updatedAt||0))conversations[index]=remote;
      }
      conversations.sort((a,b)=>new Date(b.updatedAt||b.createdAt||0)-new Date(a.updatedAt||a.createdAt||0));
      conversations=conversations.slice(0,50);
      localStorage.setItem(historyStorageKey,JSON.stringify(conversations));
    }catch(e){status("evTutorStatus").textContent="Cloud history could not be loaded; showing conversations saved on this device.";}
    renderConversationHistory();
    const latest=conversations.sort((a,b)=>new Date(b.updatedAt||b.createdAt)-new Date(a.updatedAt||a.createdAt))[0];
    if(latest)openSavedConversation(latest.id);else startNewConversation();
  }
  status("evHistorySearch").addEventListener("input",e=>renderConversationHistory(e.target.value));
  let tutorRequestInFlight = false;
  const sendTutorMessage = async () => {
    const question=status("evQuestion").value.trim();
    if(!question || tutorRequestInFlight)return;
    tutorRequestInFlight=true;
    const button=status("evAsk"),input=status("evQuestion"),statusLine=status("evTutorStatus");
    button.disabled=true;input.disabled=true;statusLine.textContent="EduVault is thinking…";
    if(!activeConversationId)activeConversationId=makeConversationId();
    const context=[["Country","evTutorCountry"],["University","evTutorUniversity"],["Programme","evTutorProgramme"],["Level","evTutorLevel"],["Course","evTutorCourse"],["Academic year","evTutorYear"]]
      .map(([label,id])=>[label,status(id)?.value?.trim()]).filter(([,value])=>value)
      .map(([label,value])=>label+": "+value).join("\\n");
    const contextualQuestion=(context?"Academic context:\\n"+context+"\\n\\n":"")+question;
    addChat("user",question);chat.push({role:"user",content:contextualQuestion});
    input.value="";persistConversation();
    const pending=document.createElement("div");pending.className="ev-msg assistant";pending.textContent="EduVault is thinking…";status("evChat").appendChild(pending);
    try{
      await userNow();
      const accessToken=await getAuthenticatedAccessToken();
      const {data,error}=await client.functions.invoke("edu-ai-tutor",{body:{messages:chat.slice(-12)},headers:{Authorization:"Bearer "+accessToken}});
      if(error)throw error;
      if(!data?.answer)throw new Error(data?.error||"The AI tutor did not return an answer.");
      pending.remove();
      const answer=data.answer+(Array.isArray(data.sources)&&data.sources.length?"\\n\\n### Sources\\n"+data.sources.slice(0,8).map(x=>"- ["+x.title+"]("+x.url+")").join("\\n"):"");
      chat.push({role:"assistant",content:answer});addChat("assistant",answer);persistConversation();
      statusLine.textContent=data.search_used?"Answer ready · academic sources checked.":"Answer ready.";
    }catch(e){
      pending.remove();
      let message=String(e?.message||e),code="";
      try{if(e?.context?.clone){const detail=await e.context.clone().json();message=detail?.error||message;code=detail?.code||"";}}catch(_){}
      const unavailable=/500|503|502|504|429|timeout|timed out|not configured|network|fetch|edge function|quota|credit|insufficient|provider|rate.?limit/i.test(message);
      let answer;
      if(unavailable){
        answer=offlineStudyAnswer(contextualQuestion,context);
        statusLine.textContent=code==="EDU_DAILY_LIMIT"?"Free online request limit reached. Offline study mode is available.":/quota|credit|insufficient/i.test(message)?"Online AI provider quota is unavailable. Offline study mode is available.":"Online AI is temporarily unavailable. This is a clearly labelled offline study response.";
      }else{
        answer="I couldn't complete that request: "+message+"\\n\\nYour question is still saved in this conversation. Please try again.";
        statusLine.textContent="Request failed. Your question has been kept.";
      }
      chat.push({role:"assistant",content:answer});addChat("assistant",answer);persistConversation();
    }finally{
      tutorRequestInFlight=false;button.disabled=false;input.disabled=false;input.focus();
    }
  };
  status("evAsk").addEventListener("click",sendTutorMessage);
  status("evQuestion").addEventListener("keydown",event=>{
    if(event.key!=="Enter" || event.shiftKey || event.isComposing || event.keyCode===229)return;
    event.preventDefault();event.stopPropagation();sendTutorMessage();
  });
  status("evClearChat").onclick=startNewConversation;
  loadConversationHistory().catch(e=>{status("evTutorStatus").textContent="Could not load saved chat history: "+e.message;});

  status("evSubmit").onclick=async()=>{
    const button=status("evSubmit"),out=status("evSubmitStatus");button.disabled=true;out.textContent="Submitting for review...";
    let uploadedPath=null;
    try{
      const user=await userNow(),file=status("evFile").files[0],source=status("evSourceUrl").value.trim();
      const title=status("evTitle").value.trim(),institution=status("evSubmitInstitution").value.trim();
      if(!title||!institution)throw new Error("Enter a resource title and institution.");
      if(!file&&!source)throw new Error("Upload a file or provide a source URL.");
      if(!status("evRights").checked)throw new Error("Confirm that you have permission to share this material.");
      if(source&&!/^https:\/\//i.test(source))throw new Error("Source links must use HTTPS.");
      if(file){
        if(file.size>maxBytes)throw new Error("File exceeds the 30 MB limit.");
        if(!allowed.has(file.type))throw new Error("This file type is not supported. Use PDF, Word, PowerPoint, JPG or PNG.");
        const ext=(file.name.split(".").pop()||"file").toLowerCase().replace(/[^a-z0-9]/g,"");
        uploadedPath=user.id+"/"+crypto.randomUUID()+"."+ext;
        const {error}=await client.storage.from(BUCKET).upload(uploadedPath,file,{contentType:file.type,upsert:false});
        if(error)throw error;
      }
      const row={
        title,institution,country:status("evSubmitCountry").value,institution_type:status("evInstitutionType").value,
        programme:status("evSubmitProgramme").value.trim()||null,level:status("evSubmitLevel").value.trim()||null,
        subject:status("evSubmitSubject").value.trim()||null,course_code:status("evCourseCode").value.trim()||null,
        academic_year:status("evSubmitYear").value.trim()||null,semester:status("evSemester").value||null,
        exam_type:status("evExamType").value||null,resource_type:status("evSubmitType").value,
        description:status("evDescription").value.trim()||null,source_url:source||null,storage_path:uploadedPath,
        mime_type:file?.type||null,file_size_bytes:file?.size||null,uploader_id:user.id,status:"pending"
      };
      const {error}=await client.from("edu_resources").insert(row);
      if(error)throw error;
      out.textContent="Submitted successfully. It is private to you until a reviewer approves it.";
      ["evTitle","evSubmitInstitution","evSubmitProgramme","evSubmitLevel","evSubmitSubject","evCourseCode","evSubmitYear","evDescription","evSourceUrl","evFile"].forEach(id=>status(id).value="");
      status("evRights").checked=false;
    }catch(e){
      if(uploadedPath)await client.storage.from(BUCKET).remove([uploadedPath]).catch(()=>{});
      out.textContent="Submission failed: "+e.message;
    }finally{button.disabled=false;}
  };
  searchArchive();
}
