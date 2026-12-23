export const contactLink = `<a class="footer-contact" href="mailto:contact@rotationforge.gg" title="Questions, feedback, bug reports or business inquiries? Get in touch!"><span aria-hidden="true">&#9993;</span>&nbsp;Contact</a>`;

export function siteFooter(extra = '') {
  return `<footer>RotationForge is an unofficial fan-made tool for Arknights: Endfield.${extra} ${contactLink}</footer>`;
}
