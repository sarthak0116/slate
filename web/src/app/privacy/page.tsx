import type { Metadata } from "next";
import Link from "next/link";
import { Contact, Legal, type Part } from "@/components/legal/Legal";

export const metadata: Metadata = {
  title: "Privacy at Slate",
  description: "What Slate keeps about you, which services see it, and how to have it deleted.",
};

const PARTS: Part[] = [
  {
    id: "keep",
    title: "What Slate keeps",
    body: (
      <>
        <ul>
          <li><strong>Your account:</strong> your email address if you add one, when you joined and when you last used Slate. If you sign in with Google, our sign-in service also gets the basic profile Google shares, such as your name and picture.</li>
          <li><strong>What you say when you start:</strong> your name, date of birth, gender, what you hope for and the smile you draw.</li>
          <li><strong>Your resumes:</strong> the full text, with anything you wrote in it, and the skills, score and suggestions made from it. Slate reads the text out of a PDF and does not keep the file.</li>
          <li><strong>Jobs you add:</strong> the description or link, and what Slate read from it.</li>
          <li><strong>Your drafts:</strong> every version, and when you approved or rejected it.</li>
          <li><strong>Your interviews:</strong> the questions, your answers as text, the scores and, for spoken answers, numbers such as pace and pauses.</li>
          <li><strong>Use of limited features:</strong> when you used AI, a natural voice or a job link, so that we can apply daily and hourly limits.</li>
        </ul>
        <p>The companies that host Slate may also log technical details such as your IP address and browser.</p>
      </>
    ),
  },
  {
    id: "never",
    title: "What Slate does not get",
    body: (
      <ul>
        <li><strong>Interview sound:</strong> it is measured on your device and never sent to Slate.</li>
        <li><strong>Your camera picture:</strong> on a video call it stays on your device. It is not recorded or analysed.</li>
        <li><strong>The line you try on the home page:</strong> it is checked in your browser.</li>
      </ul>
    ),
  },
  {
    id: "use",
    title: "Why we use it",
    body: (
      <>
        <p>We use it to run Slate for you: to read your resume, compare it with jobs, write drafts, run interviews and keep your work for next time. We also use it to keep Slate secure and within its limits.</p>
        <p>Your date of birth is there to check that you are 18 or older. Your gender does not affect your scores, matches, drafts or questions, and you can answer “Prefer not to say”.</p>
        <p>We do not sell your data, show ads or send your resume to employers.</p>
      </>
    ),
  },
  {
    id: "services",
    title: "Services that see some of it",
    body: (
      <>
        <p>Slate depends on other companies. Each gets only what its job needs:</p>
        <ul>
          <li><strong>Supabase</strong> stores the database and handles sign-in.</li>
          <li><strong>Vercel</strong> and <strong>Google Cloud</strong> run the website and the server behind it.</li>
          <li><strong>Resend</strong> delivers sign-in codes to your email address.</li>
          <li><strong>Google</strong> signs you in, if you choose it.</li>
          <li><strong>Cloudflare Turnstile</strong> checks that a new guest or email sign-in comes from a person.</li>
          <li><strong>Google Gemini</strong> is the AI model. The next part says what it gets.</li>
          <li><strong>ElevenLabs</strong>, when a natural voice is on, gets the words Slate speaks in an interview. They can repeat part of your answer.</li>
        </ul>
        <p>Some of these companies may handle data outside India. Their own privacy policies also apply. We may also share data when the law requires it.</p>
        <p>When you add a job link, our server opens that page. The site does not learn who you are from us.</p>
      </>
    ),
  },
  {
    id: "ai",
    title: "What the AI model gets",
    body: (
      <>
        <ul>
          <li><strong>Your resume,</strong> after Slate removes the name, email addresses, phone numbers, links and personal lines it finds. This is done by rules, which can miss something.</li>
          <li><strong>A draft line you ask to reword,</strong> as it is written, with the job’s skills.</li>
          <li><strong>The job’s description,</strong> and the skills, experience and education from your resume, to write interview questions.</li>
          <li><strong>Your interview answers,</strong> as you gave them, to write the next question. Leave out anything you do not want to share.</li>
        </ul>
        <p>Interview answers are scored by fixed rules, not by the AI model.</p>
      </>
    ),
  },
  {
    id: "browser",
    title: "Your browser",
    body: (
      <>
        <p>Slate uses cookies only to keep you signed in. It also saves choices in your browser, such as the theme, the voice, and the resume and role you picked. There are no advertising or analytics trackers.</p>
        <p>Some browsers turn speech into text by sending the sound to the company that makes them. Slate asks you before it uses one of these. You can type your answers instead.</p>
      </>
    ),
  },
  {
    id: "delete",
    title: "How long we keep it, and deleting it",
    body: (
      <>
        <p>We keep your data until you ask us to delete it. You can delete an interview yourself on the Interview page. To delete anything else, or your whole account, write to <Contact /> from the email address you use for Slate. Copies in backups can last a little longer.</p>
        <p>If you are a guest, add your email in the account menu first. Without it, we cannot tell which data is yours. If you sign out or clear your browser as a guest, you lose access to your work, but it is not deleted.</p>
      </>
    ),
  },
  {
    id: "rights",
    title: "Your choices and rights",
    body: (
      <>
        <p>You can ask us what we hold about you, ask for a copy, have it corrected or deleted, or take back your consent. You can also name someone to use these rights for you if you die or cannot act yourself. Taking back consent does not undo what was done before, and Slate may no longer work for you without the data.</p>
        <p>Write to <Contact /> for any of these, or with a complaint. If our answer does not settle it, you may be able to complain to the data protection authority where you live. In India, that is the Data Protection Board.</p>
      </>
    ),
  },
  {
    id: "age",
    title: "Age",
    body: <p>Slate is for people who are 18 or older. If you think someone younger is using it, write to us and we will delete their data.</p>,
  },
  {
    id: "changes",
    title: "Changes to this page",
    body: <p>When this page changes, so does the date at the top. If a change matters to how we use your data, we will tell you in Slate or by email before it applies. The rules for using Slate are in the <Link href="/terms">terms</Link>.</p>,
  },
];

export default function Privacy() {
  return (
    <Legal
      title="Privacy"
      updated="25 December 2026"
      short={[
        "Slate keeps your resume, drafts and interview answers so that you can come back to them.",
        "Parts of them go to an AI model. Slate first removes the contact details it finds in your resume.",
        "We do not sell your data or show ads.",
        "You can ask us to delete everything.",
      ]}
      parts={PARTS}
    />
  );
}
