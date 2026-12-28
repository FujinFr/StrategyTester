//! The verdicts against a real MongoDB. Ignored by default, see `tokens_repository.rs`.

mod common;

use common::empty_database;
use memecoin_core::TokenObservation;
use memecoin_worker::repositories::{
    AssessmentStorage, MongoAssessmentStore, unique_assessment_index_exists,
};
use memecoin_worker::services::Rules;
use mongodb::bson::{Document, doc};
use mongodb::options::IndexOptions;
use mongodb::{Collection, Database, IndexModel};

async fn only(db: &Database, collection: &str) -> Document {
    let collection: Collection<Document> = db.collection(collection);
    assert_eq!(collection.count_documents(doc! {}).await.unwrap(), 1);
    collection.find_one(doc! {}).await.unwrap().unwrap()
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_new_verdict_replaces_the_one_before_and_moves_the_token() {
    let db = empty_database("assessments").await;
    assert!(!unique_assessment_index_exists(&db).await.unwrap());
    let options = IndexOptions::builder().unique(true).build();
    let index = IndexModel::builder()
        .keys(doc! { "mint": 1 })
        .options(options);
    db.collection::<Document>("tokenassessments")
        .create_index(index.build())
        .await
        .unwrap();
    assert!(unique_assessment_index_exists(&db).await.unwrap());
    db.collection("tokens")
        .insert_one(doc! { "mint": "M", "status": "watched", "name": "N" })
        .await
        .unwrap();

    let store = MongoAssessmentStore::new(&db);
    let nothing = TokenObservation::default();
    for (at, is_final) in [(1_800_000_070, false), (1_800_000_190, true)] {
        let verdict = Rules::default().judge("M".into(), nothing, at, is_final);
        store.save(&verdict).await.unwrap();
    }
    let verdict = only(&db, "tokenassessments").await;
    assert_eq!(verdict.get_bool("isFinal"), Ok(true));
    assert_eq!(
        verdict
            .get_datetime("evaluatedAt")
            .unwrap()
            .timestamp_millis(),
        1_800_000_190_000
    );
    assert!(verdict.is_null("score"));
    let token = only(&db, "tokens").await;
    assert_eq!(token.get_str("status"), Ok("quarantined"));
    assert_eq!(token.get_str("name"), Ok("N"));
    db.drop().await.unwrap();
}
