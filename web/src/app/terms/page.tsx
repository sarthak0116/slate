import type { Metadata } from "next";
import Link from "next/link";
import { Contact, Legal, type Part } from "@/components/legal/Legal";

export const metadata: Metadata = {
  title: "Terms for using Slate",
  description: "The rules for using Slate, what it does not promise, and who owns what you write.",
};

const PARTS: Part[] = [
  {
    id: "agree",
    title: "Agreeing to these terms",
    body: <p>These terms are between you and the people who run Slate (“we”). By using Slate, as a guest or with an account, you agree to them. If you do not agree, please do not use it. The <Link href="/privacy">privacy page</Link> says what happens to your data.</p>,
  },
  {
    id: "who",
    title: "Who can use Slate",
    body: <p>You must be 18 or older. Keep your email account safe, because anyone who can read your sign-in code can open your Slate account. Tell us if you think someone else has used it.</p>,
  },
  {
    id: "yours",
    title: "What you add stays yours",
    body: (
      <>
        <p>You own your resumes, drafts and answers. You let us store and process them, and pass them to the services named on the privacy page, only to run Slate for you. This ends when they are deleted.</p>
        <p>Add only what you have the right to share. Do not upload someone else’s resume without their permission.</p>
      </>
    ),
  },
  {
    id: "check",
    title: "Check every draft yourself",
    body: (
      <>
        <p>Slate compares a draft with your resume by fixed rules. It does not check that your resume is true, and it can miss an inflated word, a changed meaning or an invented employer. Some suggestions are written by an AI model and can be wrong.</p>
        <p>You decide what to approve and send, and you are responsible for it. Slate does not send applications for you.</p>
      </>
    ),
  },
  {
    id: "jobs",
    title: "Jobs, scores and advice",
    body: (
      <>
        <p>Listings come from company career pages and from links you add. They can be out of date, wrong or closed. We do not check employers, and a listing does not mean the employer works with us. Read the original posting before you apply, and never pay anyone for a job.</p>
        <p>Resume scores, fit checks, plans and interview scores are for practice. They do not predict what an employer will decide, and Slate does not promise an interview or a job.</p>
      </>
    ),
  },
  {
    id: "rules",
    title: "What not to do",
    body: (
      <ul>
        <li>Do not use Slate to deceive an employer, pretend to be someone else or break the law.</li>
        <li>Do not try to open other people’s data, get around limits, overload Slate or collect its listings in bulk.</li>
        <li>Do not upload anything harmful, such as malware.</li>
      </ul>
    ),
  },
  {
    id: "available",
    title: "Changes and breaks in the service",
    body: <p>Slate is free to use today. Features and limits can change, and Slate can be unavailable at times. Keep your own copy of anything important. If we plan to close Slate, or to charge for something you use, we will tell you first.</p>,
  },
  {
    id: "end",
    title: "Ending your use",
    body: <p>You can stop at any time, and ask us to delete your account by writing to <Contact />. We may limit or close an account that breaks these terms or puts others at risk. When we can, we will tell you why and give you time to save your work.</p>,
  },
  {
    id: "liability",
    title: "Our responsibility",
    body: (
      <>
        <p>We provide Slate as it is, without a promise that it is free of errors or right for your purpose. As far as the law allows, we are not responsible for a lost job or other opportunity, lost data, or indirect losses that come from using it.</p>
        <p>Nothing here removes a right or a responsibility that the law does not let us limit.</p>
      </>
    ),
  },
  {
    id: "law",
    title: "Law and disputes",
    body: <p>The laws of India apply to these terms, and Indian courts can decide disputes about them. If you live elsewhere, you keep any protection your local law gives you. Please write to us first, so that we can try to put it right.</p>,
  },
  {
    id: "changes",
    title: "Changes to these terms",
    body: <p>When these terms change, so does the date at the top. We will tell you about important changes in Slate or by email before they apply.</p>,
  },
  {
    id: "contact",
    title: "Contact",
    body: <p>Write to <Contact /> with any question about these terms.</p>,
  },
];

export default function Terms() {
  return (
    <Legal
      title="Terms"
      updated="25 December 2026"
      short={[
        "Slate is for people who are 18 or older.",
        "What you write stays yours.",
        "Read every draft before you send it. You are responsible for what it says.",
        "Slate helps you prepare. It does not promise a job.",
      ]}
      parts={PARTS}
    />
  );
}
