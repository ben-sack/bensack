import SEO from '../../../components/SEO'
import GraphiteGarage from '../../../components/GraphiteGarage'

// The shell is server-rendered; the vehicle runtime and the selected vehicle's
// artwork load after mount, one vehicle at a time.
export default function GarageExhibit() {
  return (
    <>
      <SEO title="Graphite Garage" description="A study of mechanical motion: a Porsche 911 Turbo and a Toyota Tacoma, drawn in graphite." />
      <GraphiteGarage />
    </>
  )
}
