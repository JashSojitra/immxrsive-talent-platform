import type { Metadata } from "next";
import Link from "next/link";
import { ProjectWorkspace } from "@/components/project-editor/ProjectWorkspace";
import styles from "../help.module.css";

export const metadata: Metadata = {
  title: "How to add your project",
  description: "A step-by-step guide for students: add your GitHub repository, deploy a live demo with Vercel or GitHub Pages, test it on ImmXrsive and publish your project.",
};

const contents = [
  ["before", "Before you start"], ["repository", "1. Add your GitHub repository"], ["deploy", "2. Put your project online"],
  ["find-url", "3. Find your live demo URL"], ["configure", "4. Add the demo and test it"], ["no-embed", "5. If the demo won't show inside ImmXrsive"],
  ["media", "6. Add screenshots or a video"], ["publish", "7. Preview and publish"], ["problems", "Common problems"],
] as const;

export default function ProjectHelpPage() {
  return <ProjectWorkspace audience="help" title="Add your project," accent="step by step." intro="Everything you need to show your work on ImmXrsive — even if you've never deployed a website before. It takes about 20 minutes the first time.">
    <div className={styles.guide}>
      <nav aria-label="Guide contents" className={styles.contents}><p className={`ui-eyebrow ${styles.eyebrow}`}>On this page</p><ol>{contents.map(([id, label]) => <li key={id}><a href={`#${id}`}>{label}</a></li>)}</ol></nav>
      <article className={styles.body}>
        <section id="before" aria-labelledby="before-title"><h2 id="before-title">Before you start</h2>
          <p>A project on ImmXrsive can have three separate things. You don&apos;t need all of them.</p>
          <dl className={styles.terms}>
            <div><dt>GitHub repository URL</dt><dd>Where your <strong>code</strong> lives, like <code>https://github.com/your-name/your-project</code>. People can read your code there. ImmXrsive never downloads or runs it.</dd></div>
            <div><dt>Live demo URL</dt><dd>Where your <strong>running website</strong> lives, like <code>https://your-project.vercel.app</code>. This is what visitors can actually try.</dd></div>
            <div><dt>Display mode</dt><dd>How visitors meet your demo: <strong>Embedded</strong> (play it inside ImmXrsive), <strong>External</strong> (open it in a new tab), <strong>Video</strong> (watch a walkthrough first) or <strong>Static</strong> (screenshots and description only).</dd></div>
          </dl>
          <p>You also need a verified student account and a student profile (it can stay private). <Link href="/student/dashboard">Go to your student workspace</Link>.</p>
        </section>

        <section id="repository" aria-labelledby="repository-title"><h2 id="repository-title">1. Add your GitHub repository</h2>
          <ol>
            <li>Open your project on <a href="https://github.com" target="_blank" rel="noopener noreferrer">github.com</a>. Make sure the repository is <strong>public</strong> (Settings → General → Danger Zone → Change visibility).</li>
            <li>Copy the address from your browser&apos;s address bar. It looks like <code>https://github.com/your-name/your-project</code>.</li>
            <li>On ImmXrsive, go to <Link href="/student/projects/new">Add Project</Link>. Paste the address into <em>Public GitHub repository URL</em> and choose <em>Review GitHub suggestions</em> to fill in the title and description for you. You can edit everything before saving.</li>
            <li>Or skip the import and add it later under <em>03 / Source code</em> with <em>Add repository</em>.</li>
          </ol>
          <p className={styles.tip}>Your repository link is not a demo. Visitors see it as a &ldquo;View Source&rdquo; button. To let people try your project, continue to step 2.</p>
        </section>

        <section id="deploy" aria-labelledby="deploy-title"><h2 id="deploy-title">2. Put your project online</h2>
          <p>&ldquo;Deploying&rdquo; means putting your website on the internet so anyone can open it. Both options below are free for student projects.</p>
          <h3 id="vercel">Option A: Vercel (best for React, Next.js, Vite and most web apps)</h3>
          <ol>
            <li>Go to <a href="https://vercel.com/signup" target="_blank" rel="noopener noreferrer">vercel.com/signup</a> and choose <em>Continue with GitHub</em>.</li>
            <li>Choose <em>Add New…</em> → <em>Project</em>, then <em>Import</em> next to your repository.</li>
            <li>Vercel usually detects everything automatically. Leave the settings as they are and choose <em>Deploy</em>.</li>
            <li>Wait a minute or two. When you see the celebration screen, your site is live. Every time you push to GitHub, Vercel updates it.</li>
          </ol>
          <h3 id="github-pages">Option B: GitHub Pages (best for plain HTML, CSS and JavaScript, or a built game export)</h3>
          <ol>
            <li>In your repository on GitHub, open <em>Settings</em> → <em>Pages</em>.</li>
            <li>Under <em>Build and deployment</em>, set <em>Source</em> to <em>Deploy from a branch</em>, choose your <code>main</code> branch and the folder that contains your <code>index.html</code> (often <code>/ (root)</code> or <code>/docs</code>), then <em>Save</em>.</li>
            <li>Wait a minute, then refresh the page. GitHub shows <em>Your site is live at…</em> with the address.</li>
          </ol>
          <p className={styles.tip}>Unity, Godot or other game engines: export a <strong>WebGL / HTML5</strong> build first, then put that build folder on GitHub Pages or itch.io. Desktop or headset-only apps can&apos;t run in a browser — use a video instead (step 6).</p>
        </section>

        <section id="find-url" aria-labelledby="find-url-title"><h2 id="find-url-title">3. Find your live demo URL</h2>
          <ul>
            <li><strong>Vercel:</strong> open your project on vercel.com. The address under <em>Domains</em> is your live URL, like <code>https://your-project.vercel.app</code>. Use the short domain, not the long one with random letters — that one only shows a single old version.</li>
            <li><strong>GitHub Pages:</strong> Settings → Pages shows it, like <code>https://your-name.github.io/your-project/</code>.</li>
            <li><strong>Anywhere else:</strong> open your site, then copy the address from your browser&apos;s address bar.</li>
          </ul>
          <p>Check it: open the address in a private/incognito window. If it works there, it works for visitors. It must start with <code>https://</code>.</p>
        </section>

        <section id="configure" aria-labelledby="configure-title"><h2 id="configure-title">4. Add the demo and test it</h2>
          <ol>
            <li>In your project editor, find <em>05 / Live demo</em>.</li>
            <li>Paste your address into <em>Live demo URL</em>.</li>
            <li>Under <em>How visitors see your demo</em>, choose <em>Embedded — play it inside ImmXrsive</em>.</li>
            <li>Choose <strong>Test embed</strong>. ImmXrsive checks your site and tells you, in plain words, whether it can be shown. If it can, a preview opens: click around like a visitor would.</li>
            <li>If everything works in the preview, choose <em>Save project</em>. You&apos;re done.</li>
          </ol>
          <p className={styles.tip}>Visitors always get an <em>Open Externally</em> button as well, and on phones it&apos;s offered first, because a full browser tab works best on small screens.</p>
        </section>

        <section id="no-embed" aria-labelledby="no-embed-title"><h2 id="no-embed-title">5. If the demo won&apos;t show inside ImmXrsive</h2>
          <p>Some sites don&apos;t allow other websites to show them, and some need features the ImmXrsive player doesn&apos;t provide. That&apos;s normal and nothing is wrong with your project.</p>
          <ul>
            <li><strong>Test embed says the site refuses to be shown:</strong> change the display mode to <em>External — open it in a new tab</em>. Visitors get a clear button that opens your site.</li>
            <li><strong>The preview is blank, shows an error, or buttons do nothing:</strong> also use <em>External</em>. Apps that sign people in, remember things between visits or open popup windows usually need a full tab.</li>
            <li><strong>You&apos;d really like it embedded:</strong> ask ImmXrsive staff to review your demo. They can enable a fuller player for sites that need it. If you later change your live demo URL, it goes back to the standard player until staff review it again.</li>
          </ul>
          <h3 id="allow-framing">If you built the site yourself</h3>
          <p>Your site may be telling browsers &ldquo;don&apos;t show me inside other pages&rdquo;. You can allow ImmXrsive specifically. On Vercel, add a file named <code>vercel.json</code> to the top folder of your repository:</p>
          <pre className={styles.code}><code>{`{
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Content-Security-Policy",
          "value": "frame-ancestors 'self' https://immxrsive-talent-platform.vercel.app" }
      ]
    }
  ]
}`}</code></pre>
          <p>Also remove any <code>X-Frame-Options</code> setting from your project if you added one. Push the change, wait for Vercel to redeploy, then use <em>Test embed</em> again. GitHub Pages sites can be shown by default, so they don&apos;t need this.</p>
        </section>

        <section id="media" aria-labelledby="media-title"><h2 id="media-title">6. Add screenshots or a video</h2>
          <p>Screenshots and video help everyone understand your work — especially visitors on phones, or when a demo is offline.</p>
          <ul>
            <li><strong>Screenshots:</strong> after your first save, use the screenshots area under the editor to upload up to 10 images. Describe each one for people using screen readers.</li>
            <li><strong>Video walkthrough:</strong> record a short screen capture (1–3 minutes), upload it to YouTube or Vimeo, or put an MP4 file online. Under <em>06 / More evidence</em>, choose <em>Add media link</em>, pick <em>Video walkthrough URL</em> and paste the link.</li>
            <li>If you have no live demo, set the display mode to <em>Video</em> or <em>Static</em> — your project still looks complete.</li>
          </ul>
        </section>

        <section id="publish" aria-labelledby="publish-title"><h2 id="publish-title">7. Preview and publish</h2>
          <ol>
            <li>Choose <em>Save project</em>. New projects start as a <strong>private draft</strong> only you can see.</li>
            <li>Choose <em>Preview saved project</em> to see exactly what visitors will see. Try the demo there.</li>
            <li>Checklist: a description is filled in, the demo opens, the repository link works, and screenshots have descriptions.</li>
            <li>Choose <em>Publish project</em>. You can unpublish at any time — nothing is deleted.</li>
          </ol>
        </section>

        <section id="problems" aria-labelledby="problems-title"><h2 id="problems-title">Common problems</h2>
          <dl className={styles.terms}>
            <div><dt>&ldquo;Use a public HTTPS URL&rdquo;</dt><dd>The link must start with <code>https://</code> and be a public website. Links to your own computer (like <code>localhost</code>) won&apos;t work for visitors.</dd></div>
            <div><dt>I pasted my GitHub link as the demo</dt><dd>A GitHub repository page shows code, not your running app. Deploy it first (step 2) and use that address.</dd></div>
            <div><dt>The demo works for me but not in a private window</dt><dd>Your deployment may be protected. On Vercel, open the project → Settings → Deployment Protection and allow public access for production.</dd></div>
            <div><dt>Something else</dt><dd><Link href="/contact">Contact the ImmXrsive team</Link> and include your project&apos;s name and live demo URL.</dd></div>
          </dl>
          <p><Link href="/student/projects/new">Add your project now ↗</Link></p>
        </section>
      </article>
    </div>
  </ProjectWorkspace>;
}
