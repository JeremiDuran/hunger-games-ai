import { notFound } from "next/navigation";

/** Catches every unknown address, so that the visitor gets the translated page with the layout of the app. */
export default function UnknownPage() {
  notFound();
}
