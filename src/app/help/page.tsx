import Link from "next/link";
import { canPropose, isCommittee, requireUser } from "@/lib/auth";
import type { SP } from "@/components/ui";

/* The two versions say the same thing: change both together. */
const EN = (
  <>
    <h1>Help — proposing and validating changes</h1>
    <p className="lede">Anyone with the right to propose can suggest a change. A committee settles all proposals once a month, before the monthly report, so the report contains only what has been validated.</p>
    <h2>The month in five steps</h2>
    <ol className="help-steps">
      <li><strong>Propose.</strong> Open a question or an issue, choose “Propose a change”, pick the item, and give the new value, the reason and your sources. Nothing changes in the register.</li>
      <li><strong>Stack.</strong> Proposals on the same item are kept together, side by side with its current value. Several people can propose different things.</li>
      <li><strong>Deadline.</strong> Proposals received by the deadline (by default 7 days before the meeting) are decided this month. Later ones wait for the next month.</li>
      <li><strong>Decide.</strong> Members give their opinion on the Committee page. After discussion, a coordinator records the decision: accepted, not retained or postponed, always with a reason. The committee can change the wording, and settle several proposals with one decision.</li>
      <li><strong>Report.</strong> The month is closed and the monthly report is produced, with a section “Changes validated this month”.</li>
    </ol>
    <h2>What can be proposed</h2>
    <ul>
      <li>For a question: its status, title, success criterion, assessment, evidence basis, regulatory status, potential contributors and validation route.</li>
      <li>For an issue: its title, definition, why it matters, evidence, what remains unproven, next test and scope.</li>
      <li>“Other suggestion” covers the rest, such as a new source, solution or question. Once accepted, a coordinator carries it out by hand.</li>
    </ul>
    <h2>What each decision does</h2>
    <dl className="kv">
      <dt>Accept and apply</dt><dd>The new value replaces the current one at once, and the previous value stays in the history. A new status is recorded in the review of the month.</dd>
      <dt>Do not retain</dt><dd>Nothing changes. The author reads the reason under “My proposals”.</dd>
      <dt>Postpone to next month</dt><dd>The proposal comes back in the next month’s pile.</dd>
      <dt>Minor correction</dt><dd>A coordinator can settle a typo, a broken link or an obvious error without waiting for the meeting. It still appears in the monthly report.</dd>
    </dl>
    <h2>Who sees and does what</h2>
    <ul>
      <li>Authors see their own proposals and the decisions on them. Committee members see all proposals and who wrote them. Other readers see only the accepted changes, without the author’s name.</li>
      <li>The committee is made up of the coordinators and of anyone given the role “committee”. It can be a single person.</li>
      <li>Members give opinions, seen by the committee only. Only coordinators record decisions. A decision on the coordinator’s own proposal is marked as such.</li>
      <li>Authors are asked to declare any interest. The committee sees it.</li>
    </ul>
    <p className="small muted">No e-mail is sent: decisions are read here. Links between records and new solutions prepared by the research team are validated separately, under Review.</p>
  </>
);
const FR = (
  <div lang="fr">
    <h1>Aide — proposer et valider des changements</h1>
    <p className="lede">Toute personne autorisée peut proposer un changement. Un comité tranche toutes les propositions une fois par mois, avant le rapport mensuel : le rapport ne contient donc que ce qui a été validé.</p>
    <h2>Le mois en cinq étapes</h2>
    <ol className="help-steps">
      <li><strong>Proposer.</strong> Ouvrez une question ou un sujet, cliquez sur « Propose a change », choisissez l’élément, puis donnez la nouvelle valeur, la raison et vos sources. Rien ne change dans le registre.</li>
      <li><strong>Empiler.</strong> Les propositions sur un même élément sont regroupées, en regard de sa valeur actuelle. Plusieurs personnes peuvent proposer des choses différentes.</li>
      <li><strong>Date limite.</strong> Les propositions reçues avant la date limite (par défaut 7 jours avant la réunion) sont tranchées ce mois-ci. Les suivantes attendent le mois d’après.</li>
      <li><strong>Décider.</strong> Les membres donnent leur avis dans la page « Committee ». Après discussion, un coordinateur enregistre la décision : acceptée, non retenue ou reportée, toujours avec une raison. Le comité peut modifier le texte, et régler plusieurs propositions par une seule décision.</li>
      <li><strong>Publier.</strong> Le mois est clos et le rapport mensuel est produit, avec une rubrique « Changes validated this month ».</li>
    </ol>
    <h2>Ce que l’on peut proposer</h2>
    <ul>
      <li>Pour une question : son statut, son titre, son critère de réussite, son évaluation, la base des preuves, son statut réglementaire, les contributeurs possibles et la voie de validation.</li>
      <li>Pour un sujet : son titre, sa définition, son importance, les preuves, ce qui reste à prouver, le prochain test et le périmètre.</li>
      <li>« Other suggestion » couvre le reste, par exemple une nouvelle source, solution ou question. Une fois acceptée, un coordinateur la réalise à la main.</li>
    </ul>
    <h2>Effet de chaque décision</h2>
    <dl className="kv">
      <dt>Accept and apply (accepter)</dt><dd>La nouvelle valeur remplace aussitôt l’ancienne, qui reste dans l’historique. Un nouveau statut est enregistré dans la revue du mois.</dd>
      <dt>Do not retain (ne pas retenir)</dt><dd>Rien ne change. L’auteur lit la raison dans « My proposals ».</dd>
      <dt>Postpone to next month (reporter)</dt><dd>La proposition revient dans la pile du mois suivant.</dd>
      <dt>Minor correction (correction mineure)</dt><dd>Un coordinateur peut régler une faute de frappe, un lien cassé ou une erreur évidente sans attendre la réunion. Elle figure tout de même dans le rapport mensuel.</dd>
    </dl>
    <h2>Qui voit et fait quoi</h2>
    <ul>
      <li>L’auteur voit ses propositions et les décisions prises. Les membres du comité voient toutes les propositions et leurs auteurs. Les autres lecteurs ne voient que les changements acceptés, sans le nom de l’auteur.</li>
      <li>Le comité réunit les coordinateurs et toute personne ayant le rôle « committee ». Il peut se réduire à une seule personne.</li>
      <li>Les membres donnent des avis, visibles du seul comité. Seuls les coordinateurs enregistrent les décisions. Une décision sur la propre proposition du coordinateur est signalée comme telle.</li>
      <li>Les auteurs sont invités à déclarer leurs intérêts. Le comité les voit.</li>
    </ul>
    <p className="small muted">Aucun e-mail n’est envoyé : les décisions se lisent ici. Les liens entre fiches et les nouvelles solutions préparés par l’équipe de recherche se valident à part, dans « Review ».</p>
  </div>
);

export default async function HelpPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const fr = (await searchParams).lang === "fr";
  return (
    <div style={{ maxWidth: 900 }}>
      <p className="small no-print">{fr ? <Link href="/help">English</Link> : <Link href="/help?lang=fr" lang="fr">Français</Link>}
        {canPropose(user) && <> · <Link href="/proposals">My proposals</Link></>}{isCommittee(user) && <> · <Link href="/committee">Committee</Link></>}</p>
      {fr ? FR : EN}
    </div>
  );
}
