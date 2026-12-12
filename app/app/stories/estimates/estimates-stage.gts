import EstimatesPage from 'kiln/components/estimates/index'

const noop = () => {}

/** The insights of the estimates on the team of the story host (`withIssues`). */
const EstimatesStage = <template>
  <div class='kiln-shell kiln-story'>
    <EstimatesPage @project={{null}} @onProjectChange={{noop}} />
  </div>
</template>

export default EstimatesStage
