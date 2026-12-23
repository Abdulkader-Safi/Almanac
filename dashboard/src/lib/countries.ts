// Search Console names countries by three letters, the browser by two. Mostly the two are the first of
// the three. These are the others, each with its two letters at the end.
const others =
  'andad agoao alaax areae armam ataaq atftf atgag autat bdibi benbj besbq bgdbd bhsbs bihba blrby blzbz brbbb brnbn cafcf cckcc chlcl chncn civci cmrcm codcd cogcg cokck comkm cpvcv cuwcw cymky dnkdk esheh estee flkfk frofo fsmfm gingn glpgp gnbgw gnqgq grdgd grlgl gufgf guygy irlie irqiq isril jamjm kazkz korkr lbrlr lbyly macmo mafmf mdgmg mdvmv mexmx mltmt mneme mnpmp mozmz mtqmq mytyt niunu pakpk pcnpn plwpw pngpg polpl prkkp prtpt prypy pyfpf sdnsd sensn sgsgs slbsb slvsv spmpm srbrs sursr svksk svnsi swese swzsz sycsc tcdtd tkmtm tuntn turtr tuvtv ukrua uryuy wlfwf abwaw' // prettier-ignore
const two = new Map(others.split(' ').map((code) => [code.slice(0, 3), code.slice(3)]))
const names = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' })

/** "Kuwait" for "kwt". Google uses "zzz" when it doesn't know. */
export function countryName(code: string) {
  if (code === 'zzz') return 'Unknown'
  const short = two.get(code) ?? code.slice(0, 2)
  return (/^[a-z]{3}$/.test(code) && names.of(short.toUpperCase())) || code
}
