// Advisory classifier only. A trusted controller must fetch exact run/job/step evidence,
// validate the head SHA and use a durable attempt budget before requesting a rerun.
export const MAX_ATTEMPTS=3; // initial run + at most two retries
const ARTIFACT_TIMEOUT=/Failed to CreateArtifact: Failed to make request after \d+ attempts: Request timeout: \/twirp\/github\.actions\.results\.api\.v1\.ArtifactService\/CreateArtifact/;
const ARTIFACT_STEP=/^(?:Run actions\/upload-artifact@v4|Upload (?:audit artifacts|reviewed diff and reports|migration recovery inventories|coverage report|[^\n]+screenshots))$/i;
const FUNCTIONAL_ERROR=/AssertionError|\bERR_ASSERTION\b|\bnot ok\s+\d+|SyntaxError|ReferenceError|TypeError|\bFAIL(?:ED)?\s*[:\-]/i;

export function classifyRetry({conclusion,attempt,failedSteps}={}) {
  const block=reason=>({retry:false,reason,delaySeconds:0});
  if(conclusion!=='failure')return block('not-failure');
  if(!Number.isInteger(attempt)||attempt<1||attempt>=MAX_ATTEMPTS)return block('invalid-or-exhausted-budget');
  if(!Array.isArray(failedSteps)||!failedSteps.length)return block('missing-failed-step-evidence');
  for(const step of failedSteps) {
    if(typeof step?.name!=='string'||typeof step?.log!=='string')return block('invalid-step-evidence');
    // Restrict retry to an exact observed GitHub ArtifactService timeout. Never treat
    // generic network text in a functional test as infrastructure evidence.
    if(!ARTIFACT_STEP.test(step.name)||!ARTIFACT_TIMEOUT.test(step.log)||FUNCTIONAL_ERROR.test(step.log))
      return block('functional-or-unclassified-failure');
  }
  return {retry:true,reason:'artifact-service-timeout',delaySeconds:30*2**(attempt-1)};
}
